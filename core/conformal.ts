/** Mondrian conformal set on P(PD) of B1 and the olfactory cascade (E4, T2 with alpha = 0.10). */
import type { Models } from './models';
import { predictB1, predictB4 } from './predict';

export interface ConformalSet { pd: boolean; hc: boolean }

/** in_pd = (1 - p) <= q_pd ; in_hc = p <= q_hc  (scripts/cascata_e3.py). */
export function conformalSet(p: number, q_pd: number, q_hc: number): ConformalSet {
  return { pd: 1 - p <= q_pd, hc: p <= q_hc };
}

export type CascadeStep =
  | { stage: 'b1'; p_b1: number; set: ConformalSet; needsBooklets2to4: false; positive: boolean }
  | { stage: 'b1'; p_b1: number; set: ConformalSet; needsBooklets2to4: true };

/** Phase 2, step 1: booklet 1. A singleton set decides; {PD,HC} or empty asks for booklets 2-4. */
export function cascadeStep1(m: Models, bk1: number, idade: number | null, sexo: number | null): CascadeStep {
  const p = predictB1(m, bk1, idade, sexo);
  const set = conformalSet(p, m.conformal.q_pd, m.conformal.q_hc);
  if (set.pd !== set.hc) return { stage: 'b1', p_b1: p, set, needsBooklets2to4: false, positive: set.pd };
  return { stage: 'b1', p_b1: p, set, needsBooklets2to4: true };
}

/** Phase 2, step 2: all four booklets; positive if P_B4 >= Youden threshold of the validation. */
export function cascadeStep2(m: Models, upsit40: number, idade: number | null, sexo: number | null) {
  const p = predictB4(m, upsit40, idade, sexo);
  return { stage: 'b4' as const, p_b4: p, positive: p >= m.modelos.b4.youden_threshold };
}
