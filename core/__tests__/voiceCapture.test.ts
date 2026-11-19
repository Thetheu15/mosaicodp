/** Voice capture: PCM conversion, noise level, chunk accumulation / measured rate, per-repetition analysis, QR. */
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  Acumulador, analisarRepeticao, dbfs, floatToInt16, int16ToFloat, parseWav, voiceFeatures, vozDeQr, vozParaQr,
} from '..';

const G = join(__dirname, 'golden/voice');
const wav = (k: number) => {
  const b = readFileSync(join(G, `caso_${k}.wav`));
  return parseWav(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};

/** Simulate the microphone: 0.5 s of quiet noise + vowel + 0.5 s of noise, delivered as 16-bit chunks. */
function viaMicrofone(x: Float64Array, fs: number, chunk = 2048) {
  const pad = Math.round(0.5 * fs);
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2e-3;
  const full = new Float64Array(x.length + 2 * pad);
  for (let i = 0; i < full.length; i++) full[i] = i >= pad && i < pad + x.length ? x[i - pad] : rnd();
  const a = new Acumulador();
  for (let i = 0; i < full.length; i += chunk) {
    const part = int16ToFloat(floatToInt16(full.subarray(i, i + chunk)));
    a.add(part, fs, ((i + part.length) / fs) * 1000);
  }
  return a;
}

describe('PCM e nível', () => {
  test('int16 ida e volta é exata para amostras já quantizadas', () => {
    const x = Float64Array.from([0, 0.5, -0.5, -1, 32767 / 32768, 1 / 32768]);
    expect(Array.from(int16ToFloat(floatToInt16(x)))).toEqual(Array.from(x));
  });
  test('dBFS: seno de escala cheia ≈ -3 dB; amplitude 0,01 ≈ -43 dB', () => {
    const s = (A: number) => Float64Array.from({ length: 44100 }, (_, i) => A * Math.sin(2 * Math.PI * 440 * i / 44100));
    expect(dbfs(s(1))).toBeCloseTo(-3.01, 1);
    expect(dbfs(s(0.01))).toBeCloseTo(-43.01, 1);
    expect(dbfs(new Float64Array(10))).toBe(-Infinity);
  });
  test('acumulador: taxa medida = taxa declarada quando o relógio acompanha', () => {
    const { samples, sampleRate } = wav(0);
    const a = viaMicrofone(samples, sampleRate);
    expect(a.fs).toBe(44100);
    expect(Math.abs(a.taxaMedida() - 44100) / 44100).toBeLessThan(1e-9);
    expect(a.segundos).toBeCloseTo(2.5, 2);
    expect(() => a.add(new Float64Array(10), 48000, 1e6)).toThrow(/taxa/);
  });
});

describe('análise de uma repetição', () => {
  test.each([0, 1, 2, 3, 4])('caso %i: corte de 0,5 s devolve exatamente a vogal e as mesmas medidas', (k) => {
    const { samples, sampleRate } = wav(k);
    const r = analisarRepeticao(viaMicrofone(samples, sampleRate).juntar(), sampleRate, 0.5, 1);
    const f = voiceFeatures(samples, sampleRate);
    expect(r.f0).toBe(f.f0_mean);
    expect(r.jitter).toBe(f.jitter_local);
    expect(r.shimmer).toBe(f.shimmer_local);
    expect(r.hnr).toBe(f.hnr_db);
  });
  test('curta demais, ou sem voz, pede para repetir', () => {
    const { samples, sampleRate } = wav(0);
    expect(() => analisarRepeticao(samples, sampleRate, 0.5, 2)).toThrow(/curta/);
    let sd = 7;
    const ruido = Float64Array.from({ length: 3 * 44100 }, () => ((sd = (sd * 16807) % 2147483647) / 2147483647 - 0.5) * 0.02);
    expect(() => analisarRepeticao(ruido, 44100, 0.5, 1)).toThrow(/Voz/);
  });
});

describe('QR da voz', () => {
  const reg = {
    reps: [{ f0: 121.6, jitter: 0.00412, shimmer: 0.0345, hnr: 23.9, sonoro: 0.98 }],
    ruido_dbfs: -55.2, fs: 44100, fs_medida: 44098.7,
  };
  test('ida e volta (arredondado)', () => {
    const v = vozDeQr(JSON.parse(JSON.stringify(vozParaQr(reg))));
    expect(v.reps[0].f0).toBe(121.6);
    expect(v.fs_medida).toBe(44099);
    expect(v.ruido_dbfs).toBe(-55.2);
  });
  test('inválido é rejeitado', () => {
    expect(() => vozDeQr({ r: [[1, 2]], n: -50, fs: 44100, fm: 44100 })).toThrow();
    expect(() => vozDeQr({ r: [[20, 0.01, 0.03, 20, 0.9]], n: -50, fs: 44100, fm: 44100 })).toThrow(/faixa/);
    expect(() => vozDeQr({ r: [], n: -50, fs: 44100, fm: 44100 })).toThrow();
    expect(() => vozDeQr(null)).toThrow();
  });
});
