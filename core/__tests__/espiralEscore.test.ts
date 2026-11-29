/** D22: exploratory spiral score — parity with the Python reference (>= 50 vectors incl. extremes), identity and edge cases. */
import golden from './golden/espiral_escore.json';
import raw from '../../assets/espiral_escore.json';
import { ESPIRAL_MEDIDAS, escoreEspiral, parseEscoreEspiral } from '../index';

const p = parseEscoreEspiral(raw);
const vec = (x: number[]) => Object.fromEntries(ESPIRAL_MEDIDAS.map((k, i) => [k, x[i]]));
const TOL = 1e-12;

test('golden com pelo menos 50 vetores, incluindo extremos', () => {
  expect(golden.rows.length).toBeGreaterThanOrEqual(50);
});

describe('paridade TS × Python (≤ 1e-12)', () => {
  let maxEscore = 0, maxContrib = 0, maxLogit = 0;
  test.each(golden.rows.map((r, i) => [i, r] as const))('vetor %i', (_i, r) => {
    const e = escoreEspiral(p, vec(r.x))!;
    expect(e).not.toBeNull();
    maxEscore = Math.max(maxEscore, Math.abs(e.escore - r.escore));
    maxLogit = Math.max(maxLogit, Math.abs(e.logit - r.logit));
    // the pair duração + velocidade is shown as one summed bar: compare the sum with the Python per-measure contributions
    const total = e.contribuicoes.reduce((a, c) => a + c.valor, 0);
    const refTotal = r.contrib.reduce((a, b) => a + b, 0);
    maxContrib = Math.max(maxContrib, Math.abs(total - refTotal));
    const par = e.contribuicoes.find((c) => c.medidas.length === 2)!;
    maxContrib = Math.max(maxContrib, Math.abs(par.valor - (r.contrib[0] + r.contrib[1])));
    for (const c of e.contribuicoes.filter((q) => q.medidas.length === 1)) {
      maxContrib = Math.max(maxContrib, Math.abs(c.valor - r.contrib[ESPIRAL_MEDIDAS.indexOf(c.medidas[0])]));
    }
    expect(Math.abs(e.escore - r.escore)).toBeLessThanOrEqual(TOL);
    expect(Math.abs(e.logit - r.logit)).toBeLessThanOrEqual(TOL);
  });
  afterAll(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('fs').writeFileSync(`${__dirname}/golden/espiral_escore_max_abs.json`, JSON.stringify({ escore: maxEscore, contribuicoes: maxContrib, logit: maxLogit }, null, 1));
    expect(maxContrib).toBeLessThanOrEqual(TOL);
  });
});

test('identidade: β0′ + Σ contribuições = logit(escore/100)', () => {
  for (const r of golden.rows) {
    const e = escoreEspiral(p, vec(r.x))!;
    const soma = p.intercept_prev50 + e.contribuicoes.reduce((a, c) => a + c.valor, 0);
    const s = e.escore / 100;
    if (s > 1e-4 && s < 1 - 1e-4) expect(Math.abs(soma - Math.log(s / (1 - s)))).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(soma - e.logit)).toBeLessThanOrEqual(TOL * Math.max(1, Math.abs(e.logit)));
  }
});

test('par com |ρ| > 0,8 é exibido como UMA contribuição ("tempo e velocidade") e o cálculo não muda', () => {
  const e = escoreEspiral(p, vec(golden.rows[0].x))!;
  expect(e.contribuicoes).toHaveLength(4);
  const par = e.contribuicoes.find((c) => c.medidas.length === 2)!;
  expect(par.rotulo).toBe('tempo e velocidade');
  expect(par.medidas).toEqual(['duracao', 'vel_media']);
});

test('escore entre 0 e 100; medida ausente ou não finita → null', () => {
  for (const r of golden.rows) {
    const e = escoreEspiral(p, vec(r.x))!;
    expect(e.escore).toBeGreaterThanOrEqual(0);
    expect(e.escore).toBeLessThanOrEqual(100);
  }
  const x = vec(golden.rows[0].x);
  expect(escoreEspiral(p, { ...x, cv_vel: null })).toBeNull();
  expect(escoreEspiral(p, { ...x, rms_radial: Number.NaN })).toBeNull();
  expect(escoreEspiral(p, null)).toBeNull();
});

test('fora dos percentis 1–99: nomeia a medida', () => {
  const x = ESPIRAL_MEDIDAS.map((_, i) => p.median[i]);
  expect(escoreEspiral(p, vec(x))!.foraDaFaixa).toEqual([]);
  const y = [...x];
  y[3] = p.p99[3] * 1.5;
  expect(escoreEspiral(p, vec(y))!.foraDaFaixa).toEqual(['rms_radial']);
  y[0] = p.p01[0] * 0.5;
  expect(escoreEspiral(p, vec(y))!.foraDaFaixa).toEqual(['duracao', 'rms_radial']);
});

test('parâmetros: β0′ = β0 − logit(28/58) e flag própria', () => {
  const prev = 28 / 58;
  expect(Math.abs(p.intercept_prev50 - (p.intercept - Math.log(prev / (1 - prev))))).toBeLessThan(1e-12);
  expect(p.exibir_escore).toBe(true);
});
