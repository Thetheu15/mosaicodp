/** Equivalence of the TS core with the Python reference (golden files from scripts/export_models.py). */
import golden from './golden/models.json';
import rawModels from '../../assets/models.json';
import {
  cascadeStep1, cascadeStep2, conformalSet, naturalFrequency, parseModels, predictB1, predictB4, predictLinear,
  predictSpiral, priorCorrection,
} from '../index';

const m = parseModels(rawModels);
const TOL = 1e-6;
type Case = { x: (number | null)[][]; p: number[] };

const MAX: Record<string, number> = {};
function maxAbs(a: number[], b: number[], key = 'outros'): number {
  const v = Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  MAX[key] = Math.max(MAX[key] ?? 0, v);
  return v;
}
afterAll(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('fs').writeFileSync(`${__dirname}/golden/equivalencia_max_abs.json`, JSON.stringify(MAX, null, 1));
});

describe('modelos lineares (tolerância 1e-6)', () => {
  test('B1', () => {
    const g = golden.b1 as Case;
    const p = g.x.map((r) => predictB1(m, r[0], r[1], r[2]));
    expect(maxAbs(p, g.p, 'b1')).toBeLessThan(TOL);
  });
  test('B4', () => {
    const g = golden.b4 as Case;
    const p = g.x.map((r) => predictB4(m, r[0], r[1], r[2]));
    expect(maxAbs(p, g.p, 'b4')).toBeLessThan(TOL);
  });
  test('espiral', () => {
    const g = golden.espiral as Case;
    const p = g.x.map((r) => predictLinear(m.modelos.espiral, r));
    expect(maxAbs(p, g.p, 'espiral')).toBeLessThan(TOL);
    const r0 = g.x.findIndex((r) => r.every((v) => v !== null));
    const f = Object.fromEntries(m.modelos.espiral.features.map((k, i) => [k, g.x[r0][i]]));
    expect(Math.abs(predictSpiral(m, f as never) - g.p[r0])).toBeLessThan(TOL);
  });
});

test('conjunto conformal (exato, inclui as fronteiras)', () => {
  const g = golden.conformal;
  g.p.forEach((p, i) => {
    const s = conformalSet(p, m.conformal.q_pd, m.conformal.q_hc);
    expect([s.pd, s.hc]).toEqual([g.in_pd[i], g.in_hc[i]]);
  });
});

test('correção de prior (tolerância 1e-6)', () => {
  const g = golden.prior;
  g.pi_target.forEach((t, j) => {
    const p = g.p.map((v) => priorCorrection(v, g.pi_train, t));
    expect(maxAbs(p, g.p_adj[j], 'prior')).toBeLessThan(TOL);
  });
  expect(naturalFrequency(0.0234)).toEqual({ count: 23, outOf: 1000 });
});

test('cascata B1 -> conformal -> B4', () => {
  const g = golden.cascata;
  g.bk1.forEach((bk1, i) => {
    const s1 = cascadeStep1(m, bk1, g.idade[i], g.sexo[i]);
    expect(Math.abs(s1.p_b1 - g.p_b1[i])).toBeLessThan(TOL);
    expect(s1.needsBooklets2to4).toBe(g.routed[i]);
    const pos = s1.needsBooklets2to4 ? cascadeStep2(m, g.upsit40[i], g.idade[i], g.sexo[i]).positive : s1.positive;
    expect(pos).toBe(g.positive[i]);
    if (s1.needsBooklets2to4) {
      expect(Math.abs(cascadeStep2(m, g.upsit40[i], g.idade[i], g.sexo[i]).p_b4 - g.p_b4[i])).toBeLessThan(TOL);
    }
  });
});
