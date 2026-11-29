/**
 * Spiral capture helpers (etapa 3/4): the grey template the person traces and the conversion of the app's touch
 * coordinates (density-independent points, dp) to the pixel units of Zhu et al. 2025, in which the spiral model
 * (models.json) was trained. Pure TypeScript.
 *
 * Template = median Archimedean fit of the 30 HC of Zhu (runs/p6_espiral/variaveis.csv, screen coordinates, y down):
 *   r = a + b*theta, a = 450 px, b = -31 px/rad, theta from -pi/2 (top) over 2.3 turns, clockwise, outside -> inside
 *   (start radius ~499 px ~ 31 mm; spacing between turns 195 px ~ 12 mm).
 * Units: Zhu px = dp / 160 * dpi (x_dpi 403.411, y_dpi 401.594). Android's dp is nominal (160 dp per inch, bucketed
 * density), so the physical size can differ by a few percent between phones; if the screen is narrower than the
 * template, the template is drawn scaled by s < 1 and the points are divided by s, i.e. the features stay in
 * template-relative units (the scale goes into the record).
 */
import type { SpiralFeatures, SpiralPoint } from './spiral';

export const ZHU_DPI = { x: 403.411, y: 401.594 };
export const DP_PER_INCH = 160;
export const ESPIRAL_MODELO = { a: 450, b: -31, theta0: -Math.PI / 2, voltas: 2.3 };

/** Template points in Zhu px, centred at (0, 0), y down. */
export function templateZhuPx(n = 400): { x: number; y: number }[] {
  const { a, b, theta0, voltas } = ESPIRAL_MODELO;
  const span = voltas * 2 * Math.PI;
  return Array.from({ length: n }, (_, i) => {
    const th = theta0 + (span * i) / (n - 1);
    const r = a + b * th;
    return { x: r * Math.cos(th), y: r * Math.sin(th) };
  });
}

/** Bounding box of the template in dp at scale 1, relative to the spiral centre (y down). */
export function templateCaixaDp(): { minX: number; maxX: number; minY: number; maxY: number } {
  const pts = templateZhuPx().map((p) => ({ x: (p.x / ZHU_DPI.x) * DP_PER_INCH, y: (p.y / ZHU_DPI.y) * DP_PER_INCH }));
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/** Largest scale <= 1 at which the template (plus a margin in dp) fits in a w x h canvas. */
export function escalaQueCabe(w: number, h: number, margemDp = 6): number {
  const c = templateCaixaDp();
  return Math.min(1, (w - 2 * margemDp) / (c.maxX - c.minX), (h - 2 * margemDp) / (c.maxY - c.minY));
}

/** Where to put the spiral centre (dp) so that the scaled template's bounding box is centred in the canvas. */
export function centroNaTela(w: number, h: number, escala: number): { x: number; y: number } {
  const c = templateCaixaDp();
  return { x: w / 2 - ((c.minX + c.maxX) / 2) * escala, y: h / 2 - ((c.minY + c.maxY) / 2) * escala };
}

/** Touch points (dp, relative to the canvas; t in ms) -> Zhu px, undoing the drawing scale. */
export function dpParaZhuPx(pts: ReadonlyArray<SpiralPoint>, escala: number): SpiralPoint[] {
  const kx = ZHU_DPI.x / DP_PER_INCH / escala;
  const ky = ZHU_DPI.y / DP_PER_INCH / escala;
  return pts.map((p) => ({ x: p.x * kx, y: p.y * ky, t: p.t }));
}

/** One hand's attempt, as kept in the visit and sent in the QR (no raw trajectory). */
export interface EspiralRegistro {
  duracao: number;
  vel_media: number;
  cv_vel: number;
  rms_radial: number;
  pot_tremor: number;
  levantamentos: number; // finger lifts (strokes - 1): recorded, not used by the model (D10)
  escala: number;
  /** Point times come from the touch event's own timestamp (not from when the JS callback ran). Absent/false = unreliable. */
  tempoConfiavel?: boolean;
}

/**
 * Timestamp of a touch/pointer event in ms, or null when the event has none.
 * Android (RN pointer events): nativeEvent.timestamp = MotionEvent.eventTime. Web: PointerEvent.timeStamp (DOMHighResTimeStamp).
 */
export function carimboDoEvento(ne: unknown): number | null {
  const e = ne as { timestamp?: unknown; timeStamp?: unknown } | null | undefined;
  for (const v of [e?.timestamp, e?.timeStamp]) if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  return null;
}

const sig = (x: number, d = 4) => (x === 0 || !Number.isFinite(x) ? x : Number(x.toPrecision(d)));

export function registroDe(f: SpiralFeatures, tracos: number, escala: number, tempoConfiavel: boolean): EspiralRegistro {
  return {
    duracao: sig(f.duracao), vel_media: sig(f.vel_media), cv_vel: sig(f.cv_vel), rms_radial: sig(f.rms_radial),
    pot_tremor: sig(f.pot_tremor), levantamentos: Math.max(0, tracos - 1), escala: sig(escala, 3), tempoConfiavel,
  };
}

/** Minimal quality check before accepting an attempt (otherwise the agent is asked to redo it). */
export function problemaNoDesenho(pts: ReadonlyArray<SpiralPoint>): string | null {
  if (pts.length < 30) return 'Desenho muito curto. Peça para desenhar a espiral inteira, sem tirar o dedo.';
  const dur = (pts[pts.length - 1].t - pts[0].t) / 1000;
  if (dur < 1) return 'Desenho rápido demais (menos de 1 segundo). Refaça.';
  return null;
}

/** Compact array for the QR: [duracao, vel_media, cv_vel, rms_radial, pot_tremor, levantamentos, escala, tempoConfiavel (0/1)]. Old QRs have 7 entries. */
export type EspiralQr = number[];

export function paraQr(r: EspiralRegistro): EspiralQr {
  return [r.duracao, r.vel_media, r.cv_vel, r.rms_radial, r.pot_tremor, r.levantamentos, r.escala, r.tempoConfiavel === true ? 1 : 0];
}

export function deQr(a: unknown): EspiralRegistro {
  if (!Array.isArray(a) || (a.length !== 7 && a.length !== 8) || !a.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    throw new Error('QR com espiral inválida');
  }
  const [duracao, vel_media, cv_vel, rms_radial, pot_tremor, levantamentos, escala, tc] = a as number[];
  if (duracao <= 0 || vel_media <= 0 || rms_radial < 0 || pot_tremor < 0 || pot_tremor > 1 || escala <= 0 || escala > 1 || (tc !== undefined && tc !== 0 && tc !== 1)) {
    throw new Error('QR com espiral fora da faixa');
  }
  // 7-entry (old) QRs were made with performance.now() at callback time: time not reliable
  return { duracao, vel_media, cv_vel, rms_radial, pot_tremor, levantamentos, escala, tempoConfiavel: tc === 1 };
}
