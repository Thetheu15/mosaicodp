/** Prior (prevalence) correction and natural frequencies. */

/** Bayes odds shift from the training prevalence to the target prevalence. */
export function priorCorrection(p: number, piTrain: number, piTarget: number): number {
  if (!(p > 0 && p < 1) || !(piTarget > 0 && piTarget < 1) || !(piTrain > 0 && piTrain < 1)) {
    throw new Error('probabilidades e prevalências devem estar em (0, 1)');
  }
  return 1 / (1 + ((1 - p) / p) * ((1 - piTarget) / piTarget) * (piTrain / (1 - piTrain)));
}

/** "x em cada N pessoas como esta" (rounded). */
export function naturalFrequency(p: number, n = 1000): { count: number; outOf: number } {
  return { count: Math.round(p * n), outOf: n };
}
