/**
 * Exploratory spiral score (D22): the E7 logistic model refitted on the 58 people of Zhu 2025 (right hand only), with the
 * intercept corrected to an effective prevalence of 50% (beta0' = beta0 - logit(28/58)). score = 100 * sigmoid(beta0' + sum beta_k z_k).
 * It is NOT a probability or a risk and never enters the recommendation. Pure TypeScript.
 */
export const ESPIRAL_MEDIDAS = ['duracao', 'vel_media', 'cv_vel', 'rms_radial', 'pot_tremor'] as const;
export type EspiralMedida = (typeof ESPIRAL_MEDIDAS)[number];
export type EspiralMedidas = Record<EspiralMedida, number>;

export interface EspiralEscoreParams {
  exibir_escore: boolean;
  features: string[];
  median: number[]; mean: number[]; std: number[]; coef: number[];
  intercept: number; intercept_prev50: number; prevalencia_base: number;
  p01: number[]; p99: number[];
  rotulos: Record<string, string>;
  par_conjunto: { medidas: string[]; rotulo: string; rho_spearman: number };
}

export function parseEscoreEspiral(raw: unknown): EspiralEscoreParams {
  const p = raw as EspiralEscoreParams;
  const ok = (a: unknown) => Array.isArray(a) && a.length === ESPIRAL_MEDIDAS.length && a.every((v) => typeof v === 'number' && Number.isFinite(v));
  if (!p || p.features?.join() !== ESPIRAL_MEDIDAS.join() || !ok(p.mean) || !ok(p.std) || !ok(p.coef) || !ok(p.p01) || !ok(p.p99)
    || !Number.isFinite(p.intercept_prev50)) {
    throw new Error('espiral_escore.json inválido');
  }
  return p;
}

export interface Contribuicao {
  /** Measures summed in this bar (one, or the correlated pair shown jointly). */
  medidas: EspiralMedida[];
  rotulo: string;
  /** Log-odds contribution beta*z (sum of the group). */
  valor: number;
  /** Measured value(s), in the order of `medidas`. */
  medido: number[];
}

export interface EscoreEspiral {
  /** 0-100. A score on the base's effective 50% prevalence; not a probability. */
  escore: number;
  /** beta0' + sum of contributions. */
  logit: number;
  intercepto: number;
  contribuicoes: Contribuicao[];
  /** Measures outside the 1st-99th percentile of the base. */
  foraDaFaixa: EspiralMedida[];
}

/** Returns null when any measure is missing or not finite ("não calculado"). */
export function escoreEspiral(p: EspiralEscoreParams, medidas: Partial<Record<EspiralMedida, number | null>> | null): EscoreEspiral | null {
  if (!medidas) return null;
  const x = ESPIRAL_MEDIDAS.map((k) => medidas[k]);
  if (!x.every((v): v is number => typeof v === 'number' && Number.isFinite(v))) return null;
  const contrib = x.map((v, i) => p.coef[i] * ((v - p.mean[i]) / p.std[i]));
  const logit = p.intercept_prev50 + contrib.reduce((a, b) => a + b, 0);
  const par = p.par_conjunto.medidas;
  const bars: Contribuicao[] = [];
  const done = new Set<string>();
  ESPIRAL_MEDIDAS.forEach((k, i) => {
    if (done.has(k)) return;
    if (par.includes(k)) {
      const idx = par.map((q) => ESPIRAL_MEDIDAS.indexOf(q as EspiralMedida));
      par.forEach((q) => done.add(q));
      bars.push({ medidas: par as EspiralMedida[], rotulo: p.par_conjunto.rotulo, valor: idx.reduce((a, j) => a + contrib[j], 0), medido: idx.map((j) => x[j]) });
    } else {
      bars.push({ medidas: [k], rotulo: p.rotulos[k] ?? k, valor: contrib[i], medido: [x[i]] });
    }
  });
  const fora = ESPIRAL_MEDIDAS.filter((_, i) => x[i] < p.p01[i] || x[i] > p.p99[i]);
  return { escore: 100 / (1 + Math.exp(-logit)), logit, intercepto: p.intercept_prev50, contribuicoes: bars, foraDaFaixa: [...fora] };
}
