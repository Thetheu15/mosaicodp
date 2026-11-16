/** Logistic regression with the training-set median imputation and z-score (src/models/tabular.py: Prep). */
import type { LinearModel } from './models';

/** Missing values are null or NaN and get the training median. */
export function predictLinear(m: LinearModel, x: ReadonlyArray<number | null>): number {
  if (x.length !== m.features.length) throw new Error(`esperadas ${m.features.length} variáveis`);
  let z = m.intercept;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const xi = v === null || Number.isNaN(v) ? m.median[i] : v;
    z += m.coef[i] * ((xi - m.mean[i]) / m.std[i]);
  }
  return sigmoid(z);
}

export function sigmoid(z: number): number {
  return z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
}
