/** spiralFeatures() on the 58 Zhu 2025 files vs. the P6 features computed in Python (scripts/p6_espiral.py). */
import fs from 'fs';
import path from 'path';
import golden from './golden/spiral_zhu.json';
import rawModels from '../../assets/models.json';
import { parseModels, spiralFeatures, unwrap, welch, type SpiralPoint } from '../index';

const m = parseModels(rawModels);
const DIR = path.resolve(__dirname, '../../..', golden.dir);
const haveData = fs.existsSync(DIR);
// Documented tolerances (relative). Temporal features: same arithmetic (~1e-15). Spatial features depend on the
// nonlinear spiral fit (scipy least_squares/TRF in Python vs. Levenberg-Marquardt here). The objective is not
// smooth (theta is unwrapped, so the branch changes as the centre moves); in 2/58 files both optimisers stop at
// nearby non-smooth points: rms_radial differs by up to ~7e-4 and pot_tremor by up to ~2.5e-3 (relative).
// In the other 56 files both are < 1e-5.
export const REL_TOL: Record<string, number> = {
  duracao: 1e-12, vel_media: 1e-9, cv_vel: 1e-9, rms_radial: 1e-3, pot_tremor: 5e-3,
};

function readTraj(file: string): SpiralPoint[] {
  return fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).map((l) => {
    const v = l.split(',').map(Number);
    return { x: v[0], y: v[1], t: v[2] };
  });
}

(haveData ? describe : describe.skip)('58 espirais de Zhu 2025', () => {
  const rows = golden.rows as Record<string, number | string>[];
  const worst: Record<string, number> = {};
  test.each(rows.map((r) => [r.arquivo as string, r]))('%s', (file, r) => {
    const sub = (r.grupo_arquivo === 'PD') ? 'patient' : 'healthy';
    const f = spiralFeatures(readTraj(path.join(DIR, sub, file)), m.espiral_preproc);
    expect(f.n_pontos).toBe(r.n_pontos);
    expect(f.n_pausas).toBe(r.n_pausas);
    expect(f.n_reamostrado).toBe(r.n_reamostrado);
    for (const k of Object.keys(REL_TOL)) {
      const ref = r[k] as number;
      const rel = Math.abs((f as unknown as Record<string, number>)[k] - ref) / Math.abs(ref);
      worst[k] = Math.max(worst[k] ?? 0, rel);
      if (rel > 1e-5) worst[`n_acima_1e-5_${k}`] = (worst[`n_acima_1e-5_${k}`] ?? 0) + 1;
      expect(rel).toBeLessThanOrEqual(REL_TOL[k]);
    }
  });
  afterAll(() => {
    fs.writeFileSync(path.join(__dirname, 'golden', 'spiral_max_rel_diff.json'), JSON.stringify(worst, null, 1));
  });
});

test('unwrap igual ao numpy num caso simples', () => {
  const p = [0, 3, -3, 0.5, 6.5];
  const u = unwrap(p);
  for (let i = 1; i < u.length; i++) expect(Math.abs(u[i] - u[i - 1])).toBeLessThanOrEqual(Math.PI);
});

test('welch: senoide de 5 Hz concentra a potência em 5 Hz', () => {
  const fs60 = 60;
  const x = Array.from({ length: 600 }, (_, i) => Math.sin((2 * Math.PI * 5 * i) / fs60));
  const { f, pxx } = welch(x, fs60, 256);
  const k = pxx.indexOf(Math.max(...pxx));
  expect(Math.abs(f[k] - 5)).toBeLessThan(0.3);
});
