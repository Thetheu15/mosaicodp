/**
 * Voice capture helpers (etapa 3/4): PCM 16-bit buffers from the microphone -> samples, ambient-noise level, the
 * analysis of one sustained /a/ and the compact record sent in the QR. Pure TypeScript.
 * The voice module has NO score in the app (specification): only F0, jitter, shimmer and HNR are reported.
 */
import { voiceFeatures } from './voice';

/** Little-endian signed 16-bit PCM -> floats in [-1, 1). */
export function int16ToFloat(buf: ArrayBuffer): Float64Array {
  const v = new DataView(buf);
  const n = Math.floor(buf.byteLength / 2);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = v.getInt16(2 * i, true) / 32768;
  return out;
}

/** Float samples -> 16-bit PCM (the same quantisation as the microphone stream). */
export function floatToInt16(x: ArrayLike<number>): ArrayBuffer {
  const buf = new ArrayBuffer(2 * x.length);
  const v = new DataView(buf);
  for (let i = 0; i < x.length; i++) v.setInt16(2 * i, Math.max(-32768, Math.min(32767, Math.round(x[i] * 32768))), true);
  return buf;
}

/** RMS level in dBFS (0 dBFS = full-scale square wave; full-scale sine = -3 dBFS). -Infinity for silence. */
export function dbfs(x: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  return x.length ? 10 * Math.log10(s / x.length) : -Infinity;
}

/** Collects microphone chunks; checks the delivered sample rate against the wall-clock duration. */
export class Acumulador {
  private partes: Float64Array[] = [];
  private n = 0;
  fs = 0;
  private t0: number | null = null;
  private t1 = 0;

  /** tMs: wall-clock time (ms) when the chunk arrived. */
  add(x: Float64Array, fs: number, tMs: number): void {
    if (this.fs && fs !== this.fs) throw new Error('taxa de amostragem mudou durante a gravação');
    this.fs = fs;
    if (this.t0 === null) this.t0 = tMs - (1000 * x.length) / fs; // the first chunk ends when it arrives
    this.t1 = tMs;
    this.partes.push(x);
    this.n += x.length;
  }

  get amostras(): number { return this.n; }
  get segundos(): number { return this.fs ? this.n / this.fs : 0; }

  /** Samples per second of wall-clock time (≈ fs if the stream delivers what it declares). */
  taxaMedida(): number {
    const dur = this.t0 === null ? 0 : (this.t1 - this.t0) / 1000;
    return dur > 0 ? this.n / dur : 0;
  }

  juntar(): Float64Array {
    const out = new Float64Array(this.n);
    let k = 0;
    for (const p of this.partes) { out.set(p, k); k += p.length; }
    return out;
  }
}

export interface VozRepeticao { f0: number; jitter: number; shimmer: number; hnr: number; sonoro: number }

/** One sustained /a/: drop `corteS` seconds at each end (onset/offset), require `minimoS` seconds, analyse. */
export function analisarRepeticao(x: Float64Array, fs: number, corteS: number, minimoS: number): VozRepeticao {
  const c = Math.round(corteS * fs);
  const meio = x.subarray(c, Math.max(c, x.length - c));
  if (meio.length < minimoS * fs) throw new Error('Gravação curta demais. Peça para sustentar o "aaa" por mais tempo.');
  let f;
  try {
    f = voiceFeatures(meio, fs);
  } catch {
    throw new Error('Voz não detectada. Peça um "aaa" contínuo, perto do celular.');
  }
  if (f.voiced_fraction < 0.5) throw new Error('Voz falhou em boa parte da gravação. Repita o "aaa" contínuo.');
  return { f0: f.f0_mean, jitter: f.jitter_local, shimmer: f.shimmer_local, hnr: f.hnr_db, sonoro: f.voiced_fraction };
}

export interface VozRegistro {
  reps: VozRepeticao[];
  ruido_dbfs: number;
  fs: number; // sample rate declared by the stream
  fs_medida: number; // samples / wall-clock seconds over the recordings
}

const sig = (x: number, d = 4) => (x === 0 || !Number.isFinite(x) ? x : Number(x.toPrecision(d)));

export function arredondarVoz(r: VozRegistro): VozRegistro {
  return {
    reps: r.reps.map((p) => ({ f0: sig(p.f0), jitter: sig(p.jitter), shimmer: sig(p.shimmer), hnr: sig(p.hnr), sonoro: sig(p.sonoro, 3) })),
    ruido_dbfs: sig(r.ruido_dbfs, 3), fs: r.fs, fs_medida: Math.round(r.fs_medida),
  };
}

/** QR: {r: [[f0, jitter, shimmer, hnr, sonoro], ...], n: noise dBFS, fs, fm: measured fs}. */
export interface VozQr { r: number[][]; n: number; fs: number; fm: number }

export function vozParaQr(r: VozRegistro): VozQr {
  const a = arredondarVoz(r);
  return { r: a.reps.map((p) => [p.f0, p.jitter, p.shimmer, p.hnr, p.sonoro]), n: a.ruido_dbfs, fs: a.fs, fm: a.fs_medida };
}

export function vozDeQr(q: unknown): VozRegistro {
  const o = q as VozQr;
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!o || !Array.isArray(o.r) || o.r.length < 1 || o.r.length > 5 || !num(o.n) || !num(o.fs) || !num(o.fm)) {
    throw new Error('QR com voz inválida');
  }
  const reps = o.r.map((p) => {
    if (!Array.isArray(p) || p.length !== 5 || !p.every(num)) throw new Error('QR com voz inválida');
    const [f0, jitter, shimmer, hnr, sonoro] = p as number[];
    if (f0 < 50 || f0 > 700 || jitter < 0 || jitter > 1 || shimmer < 0 || shimmer > 2 || sonoro < 0 || sonoro > 1) {
      throw new Error('QR com voz fora da faixa');
    }
    return { f0, jitter, shimmer, hnr, sonoro };
  });
  return { reps, ruido_dbfs: o.n, fs: o.fs, fs_medida: o.fm };
}
