/** Texto de segurança (itens 8-10 da revisão): só texto exibido; a recomendação não muda em nenhum caso. */
import { readFileSync } from 'fs';
import { join } from 'path';
import { parseModels } from '../../core';
import {
  decisaoExclusoes, decisaoLivreto1, decisaoLivretos234, lerQr, montarQr, novaVisita, type Decisao, type Visita,
} from '../flow';
import { resumir } from '../medico';
import { AVISO_REAVALIAR, avisosDaSaida, EXCLUSOES, SUBTITULO_INICIO } from '../protocol';

const m = parseModels(JSON.parse(readFileSync(join(__dirname, '../../assets/models.json'), 'utf8')));
const MC = String(m.proveniencia.commit);

const reg = (vel: number) => ({ duracao: 8.5, vel_media: vel, cv_vel: 0.41, rms_radial: 17.2, pot_tremor: 0.012,
  levantamentos: 0, escala: 1, tempoConfiavel: true });
const voz = { reps: [0, 1, 2].map((i) => ({ f0: 120 + i, jitter: 0.005, shimmer: 0.04, hnr: 20, sonoro: 0.95 })),
  ruido_dbfs: -55, fs: 44100, fs_medida: 44100 };
const MODULOS: Partial<Visita> = { espiral: { D: reg(680), E: reg(600) }, voz };

function decidir(v: Visita): Decisao {
  let d = decisaoExclusoes(v.exclusoes);
  if (d === null) d = decisaoLivreto1(m, v) ?? decisaoLivretos234(m, v);
  return d;
}

function visita(over: Partial<Visita>): Visita {
  return { ...novaVisita('X1', Date.UTC(2026, 10, 30, 12), 'id'), maior60: true, queixas: ['tremor'], consentimento: true,
    idade: 70, sexo: 0, mao: 'D', ...over };
}

/** Todos os casos: livreto 1 de 0 a 10, livretos 2-4 em três níveis, idade/sexo, e cada exclusão. */
function casos(): Partial<Visita>[] {
  const out: Partial<Visita>[] = [];
  for (const sexo of [0, 1] as const) {
    for (const idade of [60, 72, 88]) {
      for (let bk1 = 0; bk1 <= 10; bk1++) {
        for (const b of [[1, 1, 1], [5, 6, 5], [10, 10, 10]] as [number, number, number][]) {
          out.push({ sexo, idade, bk1, bk234: b, exclusoes: [] });
        }
      }
    }
  }
  for (const e of EXCLUSOES) out.push({ exclusoes: [e.id] });
  return out;
}

describe('item 8: aviso em "Reavaliar em 12 meses"', () => {
  test('texto exato e só para reavaliar', () => {
    expect(AVISO_REAVALIAR).toBe('Um teste de olfato normal não exclui a doença de Parkinson. Queixas motoras (tremor, lentidão, '
      + 'rigidez) devem ser avaliadas pelo médico, independentemente deste resultado.');
    expect(avisosDaSaida('reavaliar')).toEqual([AVISO_REAVALIAR]);
    for (const d of ['encaminhar', 'remarcar', null, undefined]) expect(avisosDaSaida(d)).toEqual([]);
  });
  test('agente e médico mostram o aviso exatamente quando a saída é reavaliar', () => {
    let nReav = 0;
    for (const c of casos()) {
      const v0 = visita(c);
      const d = decidir(v0);
      if (d === 'remarcar') continue;
      const r = resumir(m, lerQr(montarQr({ ...v0, decisao: d }, MC)));
      expect(avisosDaSaida(d).length > 0).toBe(d === 'reavaliar');                       // tela do agente
      expect(avisosDaSaida(r.recomendacao)).toEqual(avisosDaSaida(d));                   // modo médico
      if (d === 'reavaliar') nReav++;
    }
    expect(nReav).toBeGreaterThan(0);
  });
});

describe('item 9: subtítulo da tela inicial', () => {
  test('texto exato', () => expect(SUBTITULO_INICIO).toBe('Apoio à triagem na atenção primária'));
});

describe('item 10: painel de voz e espiral em todas as recomendações', () => {
  test('encaminhar, reavaliar e exclusão permanente trazem os módulos de espiral e voz', () => {
    const vistos = new Set<string>();
    for (const c of casos()) {
      const v0 = visita({ ...c, ...MODULOS });
      const d = decidir(v0);
      if (d === 'remarcar') continue;
      const r = resumir(m, lerQr(montarQr({ ...v0, decisao: d }, MC)));
      expect(r.modulos.map((x) => x.id)).toEqual(['olfato', 'espiral', 'voz']);
      expect(r.modulos[1].selo).toBe('completo');
      expect(r.modulos[2].selo).toBe('completo');
      vistos.add(`${d}:${c.exclusoes?.length ? 'exclusao' : 'livretos'}`);
    }
    expect(vistos).toEqual(new Set(['encaminhar:livretos', 'reavaliar:livretos', 'encaminhar:exclusao']));
  });
});

describe('recomendação idêntica com e sem módulos', () => {
  test('em todos os casos: agente, QR e modo médico', () => {
    for (const c of casos()) {
      const sem = visita(c);
      const com = visita({ ...c, ...MODULOS });
      const dSem = decidir(sem);
      expect(decidir(com)).toBe(dSem);
      if (dSem === 'remarcar') continue;
      const rSem = resumir(m, lerQr(montarQr({ ...sem, decisao: dSem }, MC)));
      const rCom = resumir(m, lerQr(montarQr({ ...com, decisao: dSem }, MC)));
      expect(rCom.recomendacao).toBe(rSem.recomendacao);
      expect(rCom.recomendacao).toBe(dSem);
      expect(rCom.coerente && rSem.coerente).toBe(true);
    }
  });
});
