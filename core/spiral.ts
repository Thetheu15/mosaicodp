/**
 * Spiral features (P6 / E7 with deviation D10), a TypeScript port of scripts/p6_espiral.py:
 *   duracao, vel_media, cv_vel  -> raw samples, valid consecutive pairs only (0 < dt <= 50 ms)
 *   rms_radial, pot_tremor      -> trajectory resampled to 60 Hz (linear interpolation), Archimedean spiral
 *                                  r = a + b*theta fitted by nonlinear least squares (Levenberg-Marquardt here,
 *                                  scipy least_squares/TRF in Python), relative 4-7 Hz Welch power of the residual.
 * Pure TypeScript: no React / React Native / platform APIs.
 */
import type { SpiralPreproc } from './models';

export interface SpiralPoint { x: number; y: number; t: number } // t in ms

export interface SpiralFeatures {
  duracao: number;
  vel_media: number;
  cv_vel: number;
  rms_radial: number;
  pot_tremor: number;
  n_pontos: number;
  n_pausas: number;
  n_reamostrado: number;
  fit: { cx: number; cy: number; a: number; b: number };
}

/** Keep a point only if its timestamp exceeds every earlier timestamp (D10); t converted to seconds. */
export function cleanTrajectory(pts: ReadonlyArray<SpiralPoint>): { x: number[]; y: number[]; t: number[] } {
  const x: number[] = [], y: number[] = [], t: number[] = [];
  let maxT = -Infinity;
  for (const p of pts) {
    if (p.t > maxT) {
      x.push(p.x); y.push(p.y); t.push(p.t / 1000);
    }
    maxT = Math.max(maxT, p.t);
  }
  return { x, y, t };
}

export function temporalFeatures(x: number[], y: number[], t: number[], maxGapMs: number) {
  let sumD = 0, sumT = 0, nPaus = 0;
  const v: number[] = [];
  for (let i = 1; i < t.length; i++) {
    const dt = t[i] - t[i - 1];
    const dtMs = Math.round(dt * 1000 * 1e6) / 1e6;
    const d = Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
    if (dtMs > 0 && dtMs <= maxGapMs) {
      sumD += d; sumT += dt; v.push(d / dt);
    }
    if (dtMs > maxGapMs) nPaus++;
  }
  const m = mean(v);
  const sd = Math.sqrt(mean(v.map((u) => (u - m) ** 2)));
  return { duracao: t[t.length - 1] - t[0], vel_media: sumD / sumT, cv_vel: sd / m, n_pausas: nPaus };
}

/** np.interp on np.arange(t0, tN, 1/fs). */
export function resample(x: number[], y: number[], t: number[], fs: number) {
  const step = 1 / fs;
  const n = Math.max(0, Math.ceil((t[t.length - 1] - t[0]) / step));
  const rx = new Array<number>(n), ry = new Array<number>(n), rt = new Array<number>(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const ti = t[0] + i * step;
    while (j < t.length - 2 && t[j + 1] < ti) j++;
    const w = t[j + 1] === t[j] ? 0 : (ti - t[j]) / (t[j + 1] - t[j]);
    const wc = Math.min(1, Math.max(0, w));
    rx[i] = x[j] + wc * (x[j + 1] - x[j]);
    ry[i] = y[j] + wc * (y[j + 1] - y[j]);
    rt[i] = ti;
  }
  return { x: rx, y: ry, t: rt };
}

/** numpy.unwrap (period 2*pi). */
export function unwrap(p: number[]): number[] {
  const out = p.slice();
  let corr = 0;
  for (let i = 1; i < p.length; i++) {
    const dd = p[i] - p[i - 1];
    let ddmod = mod(dd + Math.PI, 2 * Math.PI) - Math.PI;
    if (ddmod === -Math.PI && dd > 0) ddmod = Math.PI;
    if (Math.abs(dd) >= Math.PI) corr += ddmod - dd;
    out[i] = p[i] + corr;
  }
  return out;
}

function polar(x: number[], y: number[], cx: number, cy: number) {
  const r = x.map((xi, i) => Math.hypot(xi - cx, y[i] - cy));
  const th = unwrap(x.map((xi, i) => Math.atan2(y[i] - cy, xi - cx)));
  return { r, th };
}

function residuals(x: number[], y: number[], p: number[]): number[] {
  const { r, th } = polar(x, y, p[0], p[1]);
  return r.map((ri, i) => ri - (p[2] + p[3] * th[i]));
}

/** Fit r = a + b*theta around (cx, cy); start = centroid + linear fit, as in Python. */
export function fitSpiral(x: number[], y: number[]): { params: number[]; residual: number[] } {
  const c0 = [mean(x), mean(y)];
  const { r, th } = polar(x, y, c0[0], c0[1]);
  const [a0, b0] = linFit(th, r);
  let p = [c0[0], c0[1], a0, b0];
  let res = residuals(x, y, p);
  let cost = sumSq(res);
  let lambda = 1e-3;
  for (let it = 0; it < 1000; it++) {
    const J = jacobian(x, y, p);
    const JtJ = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, k) => {
      let s = 0;
      for (let n = 0; n < res.length; n++) s += J[n][i] * J[n][k];
      return s;
    }));
    const g = Array.from({ length: 4 }, (_, i) => {
      let s = 0;
      for (let n = 0; n < res.length; n++) s += J[n][i] * res[n];
      return s;
    });
    let improved = false;
    while (lambda < 1e16) {
      const A = JtJ.map((row, i) => row.map((v, k) => (i === k ? v * (1 + lambda) : v)));
      const delta = solve4(A, g.map((v) => -v));
      const pn = p.map((v, i) => v + delta[i]);
      const rn = residuals(x, y, pn);
      const cn = sumSq(rn);
      if (cn < cost) {
        const rel = (cost - cn) / cost;
        const stepSmall = delta.every((d, i) => Math.abs(d) <= 1e-14 * (1e-14 + Math.abs(p[i])));
        p = pn; res = rn; cost = cn; lambda = Math.max(lambda / 10, 1e-12); improved = true;
        if (rel < 1e-15 || stepSmall) return { params: p, residual: res };
        break;
      }
      lambda *= 10;
    }
    if (!improved) break;
  }
  return { params: p, residual: res };
}

function jacobian(x: number[], y: number[], p: number[]): number[][] {
  const [cx, cy, , b] = p;
  const { th } = polar(x, y, cx, cy);
  return x.map((xi, i) => {
    const dx = xi - cx, dy = y[i] - cy;
    const r2 = dx * dx + dy * dy, r = Math.sqrt(r2);
    return [-dx / r - (b * dy) / r2, -dy / r + (b * dx) / r2, -1, -th[i]];
  });
}

/** scipy.signal.detrend(type='linear'). */
export function detrendLinear(e: number[]): number[] {
  const idx = e.map((_, i) => i);
  const [a, b] = linFit(idx, e);
  return e.map((v, i) => v - (a + b * i));
}

/** scipy.signal.welch(window='hann', nperseg, noverlap=nperseg//2, detrend='constant', density, onesided). */
export function welch(e: number[], fs: number, nperseg: number): { f: number[]; pxx: number[] } {
  const N = nperseg;
  const step = N - Math.floor(N / 2);
  const w = Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); // periodic Hann
  const scale = 1 / (fs * w.reduce((s, v) => s + v * v, 0));
  const nf = Math.floor(N / 2) + 1;
  const pxx = new Array<number>(nf).fill(0);
  const nSeg = Math.floor((e.length - N) / step) + 1;
  for (let s = 0; s < nSeg; s++) {
    const seg = e.slice(s * step, s * step + N);
    const m = mean(seg);
    const xw = seg.map((v, i) => (v - m) * w[i]);
    for (let k = 0; k < nf; k++) {
      let re = 0, im = 0;
      for (let n = 0; n < N; n++) {
        const ang = (-2 * Math.PI * k * n) / N;
        re += xw[n] * Math.cos(ang);
        im += xw[n] * Math.sin(ang);
      }
      let v = (re * re + im * im) * scale;
      const isNyq = N % 2 === 0 && k === nf - 1;
      if (k > 0 && !isNyq) v *= 2;
      pxx[k] += v / nSeg;
    }
  }
  return { f: Array.from({ length: nf }, (_, k) => (k * fs) / N), pxx };
}

export function spiralFeatures(pts: ReadonlyArray<SpiralPoint>, cfg: SpiralPreproc): SpiralFeatures {
  const { x, y, t } = cleanTrajectory(pts);
  if (x.length < 10) throw new Error('espiral com poucos pontos');
  const tf = temporalFeatures(x, y, t, cfg.max_gap_ms);
  const u = resample(x, y, t, cfg.fs);
  const { params, residual } = fitSpiral(u.x, u.y);
  const d = detrendLinear(residual);
  const { f, pxx } = welch(d, cfg.fs, Math.min(cfg.welch_nperseg, d.length));
  let band = 0, tot = 0;
  f.forEach((fk, k) => {
    if (fk >= cfg.tremor_band[0] && fk <= cfg.tremor_band[1]) band += pxx[k];
    if (fk >= cfg.total_band[0] && fk <= cfg.total_band[1]) tot += pxx[k];
  });
  return {
    duracao: tf.duracao, vel_media: tf.vel_media, cv_vel: tf.cv_vel,
    rms_radial: Math.sqrt(mean(residual.map((v) => v * v))), pot_tremor: band / tot,
    n_pontos: x.length, n_pausas: tf.n_pausas, n_reamostrado: u.x.length,
    fit: { cx: params[0], cy: params[1], a: params[2], b: params[3] },
  };
}

// ---------- small numerics ----------
function mean(a: number[]): number {
  let s = 0;
  for (const v of a) s += v;
  return s / a.length;
}

function sumSq(a: number[]): number {
  let s = 0;
  for (const v of a) s += v * v;
  return s;
}

function mod(a: number, m: number): number {
  return ((a % m) + m) % m;
}

/** Least-squares line: returns [intercept, slope]. */
function linFit(x: number[], y: number[]): [number, number] {
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < x.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
  }
  const b = sxy / sxx;
  return [my - b * mx, b];
}

function solve4(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const xs = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * xs[k];
    xs[r] = s / M[r][r];
  }
  return xs;
}
