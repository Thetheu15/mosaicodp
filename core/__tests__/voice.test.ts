/** voiceFeatures() on synthetic vowels with known jitter / shimmer / noise (scripts/make_voice_synthetic.py). */
import fs from 'fs';
import path from 'path';
import truth from './golden/voice/verdade.json';
import { parseWav, voiceFeatures } from '../index';

const results: Record<string, unknown> = {};

test.each(Object.entries(truth))('%s', (name, tr) => {
  const buf = fs.readFileSync(path.join(__dirname, 'golden', 'voice', `${name}.wav`));
  const { samples, sampleRate } = parseWav(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  expect(sampleRate).toBe(44100);
  const f = voiceFeatures(samples, sampleRate);
  results[name] = { verdade: tr, medido: f };
  expect(Math.abs(f.f0_mean - tr.f0) / tr.f0).toBeLessThan(0.02);
  expect(f.jitter_local).toBeGreaterThan(0);
  expect(f.shimmer_local).toBeGreaterThan(0);
});

afterAll(() => {
  fs.writeFileSync(path.join(__dirname, 'golden', 'voice', 'resultado_ts.json'), JSON.stringify(results, null, 1));
});
