/** Spiral capture: template geometry vs. Zhu, dp <-> Zhu px conversion, drawing-scale invariance, QR encoding. */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import {
  centroNaTela, deQr, dpParaZhuPx, DP_PER_INCH, escalaQueCabe, ESPIRAL_MODELO, paraQr, parseModels, problemaNoDesenho,
  registroDe, carimboDoEvento, spiralFeatures, templateCaixaDp, templateZhuPx, ZHU_DPI, type SpiralPoint,
} from '..';

import golden from './golden/spiral_zhu.json';

const m = parseModels(JSON.parse(readFileSync(join(__dirname, '../../assets/models.json'), 'utf8')));
const cfg = m.espiral_preproc;

/** A person tracing the template in dp at the given drawing scale, ~60 Hz, with a small 5 Hz wobble. */
function tracado(escala: number, wobble = 0, n = 600, durMs = 9000): SpiralPoint[] {
  const tpl = templateZhuPx(n);
  return tpl.map((p, i) => {
    const t = (i * durMs) / (n - 1);
    const w = wobble * Math.sin(2 * Math.PI * 5 * (t / 1000));
    const r = Math.hypot(p.x, p.y);
    const k = (r + w) / r;
    return { x: 200 + (p.x * k / ZHU_DPI.x) * DP_PER_INCH * escala, y: 300 + (p.y * k / ZHU_DPI.y) * DP_PER_INCH * escala, t };
  });
}

describe('modelo da espiral (mediana dos 30 HC de Zhu)', () => {
  test('começa no topo com raio ~499 px e dá 2,3 voltas', () => {
    const tpl = templateZhuPx(1000);
    expect(tpl[0].x).toBeCloseTo(0, 6);
    expect(tpl[0].y).toBeCloseTo(-(ESPIRAL_MODELO.a - ESPIRAL_MODELO.b * Math.PI / 2), 6);
    const rFim = Math.hypot(tpl[999].x, tpl[999].y);
    expect(rFim).toBeGreaterThan(35);
    expect(rFim).toBeLessThan(60);
  });
  test('caixa de ~320 x 360 dp: cabe inteira em 360 x 420 dp, reduz em 320 x 360', () => {
    const c = templateCaixaDp();
    expect(c.maxX - c.minX).toBeGreaterThan(300);
    expect(c.maxX - c.minX).toBeLessThan(330);
    expect(c.maxY - c.minY).toBeGreaterThan(350);
    expect(c.maxY - c.minY).toBeLessThan(370);
    expect(c.minY).toBeLessThan(-190); // starts at the top, ~31 mm from the centre
    expect(escalaQueCabe(360, 420)).toBe(1);
    expect(escalaQueCabe(320, 360)).toBeLessThan(1);
    expect(escalaQueCabe(320, 360)).toBeGreaterThan(0.95);
    const ctr = centroNaTela(400, 500, 1);
    expect(ctr.y + c.minY).toBeCloseTo(500 - (ctr.y + c.maxY), 9); // vertically centred
  });
});

describe('conversão dp -> px de Zhu', () => {
  test('traçado perfeito do modelo: ajuste recupera a e b do modelo, desvio radial ~0', () => {
    const f = spiralFeatures(dpParaZhuPx(tracado(1), 1), cfg);
    expect(Math.abs(f.fit.b)).toBeCloseTo(Math.abs(ESPIRAL_MODELO.b), 0);
    expect(f.rms_radial).toBeLessThan(1.5); // only the small x/y dpi anisotropy remains
    expect(f.duracao).toBeCloseTo(9, 6);
  });
  test('mesmas variáveis com a espiral reduzida (escala 0,9) e desfeita na conversão', () => {
    const a = spiralFeatures(dpParaZhuPx(tracado(1, 8), 1), cfg);
    const b = spiralFeatures(dpParaZhuPx(tracado(0.9, 8 * 0.9 / 0.9), 0.9), cfg);
    for (const k of ['duracao', 'vel_media', 'cv_vel', 'rms_radial', 'pot_tremor'] as const) {
      expect(b[k]).toBeCloseTo(a[k], 6);
    }
  });
  test('tremor de 5 Hz aparece na potência 4-7 Hz', () => {
    const liso = spiralFeatures(dpParaZhuPx(tracado(1, 0), 1), cfg);
    const tremor = spiralFeatures(dpParaZhuPx(tracado(1, 15), 1), cfg);
    expect(tremor.pot_tremor).toBeGreaterThan(0.5);
    expect(tremor.pot_tremor).toBeGreaterThan(liso.pot_tremor);
    expect(tremor.rms_radial).toBeGreaterThan(liso.rms_radial);
  });
  const DIR = join(__dirname, '../../..', golden.dir);
  (existsSync(DIR) ? test : test.skip)('ida e volta por dp preserva as variáveis nos 58 arquivos de Zhu', () => {
    for (const r of golden.rows as { arquivo: string }[]) {
      const f = ['healthy', 'patient'].map((g) => join(DIR, g, r.arquivo)).find(existsSync)!;
      const pts: SpiralPoint[] = readFileSync(f, 'utf8').trim().split(/\r?\n/).map((l) => {
        const v = l.split(',').map(Number);
        return { x: v[0], y: v[1], t: v[2] };
      });
      const direto = spiralFeatures(pts, cfg);
      const dp = pts.map((p) => ({ x: p.x / ZHU_DPI.x * DP_PER_INCH, y: p.y / ZHU_DPI.y * DP_PER_INCH, t: p.t }));
      const volta = spiralFeatures(dpParaZhuPx(dp, 1), cfg);
      for (const k of ['duracao', 'vel_media', 'cv_vel', 'rms_radial', 'pot_tremor'] as const) {
        expect(Math.abs(volta[k] - direto[k]) / Math.abs(direto[k])).toBeLessThan(1e-3);
      }
    }
  });
});

describe('registro e QR', () => {
  test('ida e volta pelo QR (4 algarismos significativos)', () => {
    const f = spiralFeatures(dpParaZhuPx(tracado(1, 8), 1), cfg);
    const r = registroDe(f, 3, 1, true);
    expect(r.levantamentos).toBe(2);
    expect(deQr(paraQr(r))).toEqual(r);
    expect(Math.abs(r.vel_media - f.vel_media) / f.vel_media).toBeLessThan(1e-3);
  });
  test('QR inválido é rejeitado', () => {
    expect(() => deQr([1, 2, 3])).toThrow();
    expect(() => deQr([1, 2, 3, 4, 2, 0, 1])).toThrow(); // pot_tremor > 1
    expect(() => deQr([1, 2, 3, 4, 0.1, 0, 1.5])).toThrow(); // escala > 1
    expect(() => deQr([1, 2, 3, 4, 0.1, 0, NaN])).toThrow();
  });
  test('desenho curto ou rápido pede para refazer', () => {
    expect(problemaNoDesenho(tracado(1).slice(0, 20))).toMatch(/curto/);
    expect(problemaNoDesenho(tracado(1, 0, 100, 500))).toMatch(/rápido/);
    expect(problemaNoDesenho(tracado(1))).toBeNull();
  });
});

test('carimbo do evento: Android (timestamp) e web (timeStamp); sem carimbo = null', () => {
  expect(carimboDoEvento({ timestamp: 123456.5 })).toBe(123456.5);
  expect(carimboDoEvento({ timeStamp: 98.25 })).toBe(98.25);
  expect(carimboDoEvento({})).toBeNull();
  expect(carimboDoEvento({ timestamp: 0 })).toBeNull();
  expect(carimboDoEvento({ timestamp: Number.NaN, timeStamp: 5 })).toBe(5);
  expect(carimboDoEvento(null)).toBeNull();
});
