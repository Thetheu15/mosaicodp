/**
 * Voice features for a sustained /a/: local jitter, local shimmer and HNR (Praat-style definitions).
 * Simplified Praat-like algorithm (Boersma 1993), pure TypeScript:
 *   1. F0 per 10 ms frame by normalised autocorrelation (Hann window of 3 periods of the floor pitch, divided by the
 *      window autocorrelation), parabolic peak interpolation; voiced if r >= 0.45 and frame RMS >= 3% of the max.
 *   2. Pulses: each period = lag (0.8-1.2 x local T0) maximising the normalised cross-correlation of one period of
 *      waveform with the next (Praat "periodic, cc"-like); amplitude = interpolated maximum in each period.
 *      F0 candidates get an octave cost (0.05/octave) that favours the shortest lag among near-equal peaks.
 *   3. Jitter (local) = mean |T_i - T_{i-1}| / mean T; shimmer (local) = mean |A_i - A_{i-1}| / mean A, using only
 *      consecutive periods within 0.1-20 ms and period ratio <= 1.3 (amplitude ratio <= 1.6), as Praat's defaults.
 *   4. HNR (dB) = mean over voiced frames of 10*log10(r / (1 - r)).
 * The voice module has NO score in the app; these are descriptive measurements only.
 */

export interface VoiceFeatures {
  f0_mean: number;
  jitter_local: number;
  shimmer_local: number;
  hnr_db: number;
  n_pulses: number;
  voiced_fraction: number;
}

export interface VoiceOptions { f0Min: number; f0Max: number; voicingThreshold: number; silenceThreshold: number }
const OCTAVE_COST = 0.05;
const DEFAULTS: VoiceOptions = { f0Min: 75, f0Max: 600, voicingThreshold: 0.45, silenceThreshold: 0.03 };

/** Parse a PCM 16-bit WAV (mono or the first channel). */
export function parseWav(buf: ArrayBuffer): { samples: Float64Array; sampleRate: number } {
  const dv = new DataView(buf);
  const tag = (o: number) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('não é WAV');
  let off = 12, fmt: { ch: number; sr: number; bits: number; audioFormat: number } | null = null;
  while (off + 8 <= dv.byteLength) {
    const id = tag(off), size = dv.getUint32(off + 4, true), body = off + 8;
    if (id === 'fmt ') {
      fmt = { audioFormat: dv.getUint16(body, true), ch: dv.getUint16(body + 2, true),
        sr: dv.getUint32(body + 4, true), bits: dv.getUint16(body + 14, true) };
    } else if (id === 'data') {
      if (!fmt || fmt.audioFormat !== 1 || fmt.bits !== 16) throw new Error('WAV precisa ser PCM 16 bits');
      const n = Math.floor(size / (2 * fmt.ch));
      const s = new Float64Array(n);
      for (let i = 0; i < n; i++) s[i] = dv.getInt16(body + i * 2 * fmt.ch, true) / 32768;
      return { samples: s, sampleRate: fmt.sr };
    }
    off = body + size + (size % 2);
  }
  throw new Error('WAV sem bloco de dados');
}

interface Frame { t: number; f0: number; r: number }

function pitchTrack(x: Float64Array, fs: number, o: VoiceOptions): Frame[] {
  const win = Math.round((3 / o.f0Min) * fs);
  const hop = Math.round(0.01 * fs);
  const w = Array.from({ length: win }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / win));
  const lagMin = Math.floor(fs / o.f0Max), lagMax = Math.min(Math.ceil(fs / o.f0Min), win - 1);
  const rw = autocorr(w, lagMax + 1);
  let globalPeak = 0;
  for (const v of x) globalPeak = Math.max(globalPeak, Math.abs(v));
  const frames: Frame[] = [];
  for (let s = 0; s + win <= x.length; s += hop) {
    const seg = new Array<number>(win);
    let m = 0;
    for (let i = 0; i < win; i++) m += x[s + i];
    m /= win;
    let localPeak = 0;
    for (let i = 0; i < win; i++) {
      seg[i] = (x[s + i] - m) * w[i];
      localPeak = Math.max(localPeak, Math.abs(x[s + i] - m));
    }
    const ra = autocorr(seg, lagMax + 2);
    const t = (s + win / 2) / fs;
    if (ra[0] <= 0 || localPeak < o.silenceThreshold * globalPeak) {
      frames.push({ t, f0: 0, r: 0 });
      continue;
    }
    const rn = ra.map((v, k) => v / ra[0] / (rw[k] / rw[0]));
    // local maxima; Praat-like octave cost (favours the shortest lag among near-equal peaks)
    const peaks: number[] = [];
    for (let k = lagMin; k <= lagMax; k++) if (rn[k] > rn[k - 1] && rn[k] >= rn[k + 1]) peaks.push(k);
    let best = -1, bk = -1, bestScore = -Infinity;
    for (const k of peaks) {
      const score = rn[k] - OCTAVE_COST * Math.log2((o.f0Min * k) / fs);
      if (score > bestScore) { bestScore = score; best = rn[k]; bk = k; }
    }
    if (bk < 0 || best < o.voicingThreshold) {
      frames.push({ t, f0: 0, r: Math.max(best, 0) });
      continue;
    }
    const a = rn[bk - 1], b = rn[bk], c = rn[bk + 1];
    const den = a - 2 * b + c;
    const d = den === 0 ? 0 : (0.5 * (a - c)) / den;
    const peak = Math.min(b - 0.25 * (a - c) * d, 0.999999);
    frames.push({ t, f0: fs / (bk + d), r: peak });
  }
  return frames;
}

function autocorr(x: number[], nLag: number): number[] {
  const out = new Array<number>(nLag).fill(0);
  for (let k = 0; k < nLag; k++) {
    let s = 0;
    for (let i = 0; i + k < x.length; i++) s += x[i] * x[i + k];
    out[k] = s;
  }
  return out;
}

/** Pulses (time, amplitude) inside voiced stretches. */
function pulses(x: Float64Array, fs: number, frames: Frame[]): { t: number; a: number }[][] {
  const runs: { t0: number; t1: number }[] = [];
  let start: number | null = null;
  frames.forEach((f, i) => {
    if (f.f0 > 0 && start === null) start = i;
    if ((f.f0 === 0 || i === frames.length - 1) && start !== null) {
      const end = f.f0 > 0 ? i : i - 1;
      if (end > start) runs.push({ t0: frames[start].t, t1: frames[end].t });
      start = null;
    }
  });
  const f0At = (t: number) => {
    let best = frames[0], d = Infinity;
    for (const f of frames) if (f.f0 > 0 && Math.abs(f.t - t) < d) { d = Math.abs(f.t - t); best = f; }
    return best.f0;
  };
  const peakIn = (i0: number, i1: number) => {
    let bi = Math.max(1, i0);
    const hi = Math.min(x.length - 2, i1);
    for (let i = bi; i <= hi; i++) if (x[i] > x[bi]) bi = i;
    const a = x[bi - 1], b = x[bi], c = x[bi + 1];
    const den = a - 2 * b + c;
    const d = den === 0 ? 0 : (0.5 * (a - c)) / den;
    return { t: (bi + d) / fs, a: b - 0.25 * (a - c) * d };
  };
  // next pulse = previous + lag maximising the normalised cross-correlation of one period of waveform
  // (Praat "periodic, cc"-like); the amplitude is the interpolated maximum inside the new period.
  const ccLag = (t: number, T: number) => {
    const L = Math.round(T * fs), a0 = Math.round(t * fs) - Math.round(L / 2);
    const kLo = Math.round(0.8 * T * fs), kHi = Math.round(1.2 * T * fs);
    if (a0 < 0 || a0 + kHi + L + 1 >= x.length) return null;
    const cc = (k: number) => {
      let sxy = 0, sxx = 0, syy = 0;
      for (let i = 0; i < L; i++) {
        const u = x[a0 + i], v = x[a0 + k + i];
        sxy += u * v; sxx += u * u; syy += v * v;
      }
      return sxy / Math.sqrt(sxx * syy + 1e-30);
    };
    let bk = kLo, bv = -Infinity;
    const vals: number[] = [];
    for (let k = kLo - 1; k <= kHi + 1; k++) vals.push(cc(k));
    for (let k = kLo; k <= kHi; k++) {
      const v = vals[k - kLo + 1];
      if (v > bv) { bv = v; bk = k; }
    }
    const a = vals[bk - kLo], b = vals[bk - kLo + 1], c = vals[bk - kLo + 2];
    const den = a - 2 * b + c;
    return (bk + (den === 0 ? 0 : (0.5 * (a - c)) / den)) / fs;
  };
  return runs.map(({ t0, t1 }) => {
    const out: { t: number; a: number }[] = [];
    let T = 1 / f0At(t0);
    let p = peakIn(Math.round(t0 * fs), Math.round((t0 + T) * fs));
    out.push(p);
    while (p.t + 1.2 * T < t1) {
      const lag = ccLag(p.t, 1 / f0At(p.t));
      if (lag === null) break;
      T = lag;
      const tn = p.t + T;
      const pk = peakIn(Math.round((tn - 0.5 * T) * fs), Math.round((tn + 0.5 * T) * fs));
      p = { t: tn, a: pk.a };
      out.push(p);
    }
    return out;
  });
}

export function voiceFeatures(samples: Float64Array, sampleRate: number, opts: Partial<VoiceOptions> = {}): VoiceFeatures {
  const o = { ...DEFAULTS, ...opts };
  const frames = pitchTrack(samples, sampleRate, o);
  const voiced = frames.filter((f) => f.f0 > 0);
  if (voiced.length < 5) throw new Error('voz sem trechos sonoros suficientes');
  const runs = pulses(samples, sampleRate, frames);
  const dT: number[] = [], Ts: number[] = [], dA: number[] = [], As: number[] = [];
  let nPulses = 0;
  for (const run of runs) {
    nPulses += run.length;
    for (let i = 2; i < run.length; i++) {
      const T1 = run[i - 1].t - run[i - 2].t, T2 = run[i].t - run[i - 1].t;
      const ok = (T: number) => T >= 0.0001 && T <= 0.02;
      if (!ok(T1) || !ok(T2) || Math.max(T1, T2) / Math.min(T1, T2) > 1.3) continue;
      dT.push(Math.abs(T2 - T1)); Ts.push(T2);
      const A1 = run[i - 1].a, A2 = run[i].a;
      if (A1 > 0 && A2 > 0 && Math.max(A1, A2) / Math.min(A1, A2) <= 1.6) {
        dA.push(Math.abs(A2 - A1)); As.push(A2);
      }
    }
  }
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  return {
    f0_mean: mean(voiced.map((f) => f.f0)),
    jitter_local: mean(dT) / mean(Ts),
    shimmer_local: mean(dA) / mean(As),
    hnr_db: mean(voiced.map((f) => 10 * Math.log10(f.r / (1 - f.r)))),
    n_pulses: nPulses,
    voiced_fraction: voiced.length / frames.length,
  };
}
