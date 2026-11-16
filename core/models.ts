/** Types of app/assets/models.json (written by scripts/export_models.py). Aggregate parameters only. */
export interface LinearModel {
  features: string[];
  median: number[];
  mean: number[];
  std: number[];
  coef: number[];
  intercept: number;
  C: number;
  youden_threshold: number;
  pi_train: number;
  n_train: number;
  n_val: number;
}

export interface SpiralPreproc {
  max_gap_ms: number;
  fs: number;
  welch_nperseg: number;
  tremor_band: [number, number];
  total_band: [number, number];
}

export interface Models {
  versao_formato: number;
  modelos: { b1: LinearModel; b4: LinearModel; espiral: LinearModel };
  conformal: { alpha: number; q_pd: number; q_hc: number };
  espiral_preproc: SpiralPreproc;
  fase1: { dispensa_olfato: boolean; motivo: string };
  proveniencia: Record<string, unknown>;
}

export function parseModels(raw: unknown): Models {
  const m = raw as Models;
  if (m?.versao_formato !== 1) throw new Error('models.json: versão de formato desconhecida');
  for (const k of ['b1', 'b4', 'espiral'] as const) {
    const lm = m.modelos[k];
    const d = lm.features.length;
    if ([lm.median, lm.mean, lm.std, lm.coef].some((a) => a.length !== d)) {
      throw new Error(`models.json: dimensões inconsistentes em ${k}`);
    }
  }
  return m;
}
