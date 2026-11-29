/** Doctor mode: the summary recomputed from the QR must agree with the agent flow and with the core models. */
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  cascadeStep1, parseModels, predictB1, predictB4, predictSpiral, priorCorrection, type SpiralFeatures,
} from '../../core';
import {
  decisaoExclusoes, decisaoLivreto1, decisaoLivretos234, lerQr, montarQr, novaVisita, type Decisao, type Visita,
} from '../flow';
import { ESCORE_ESPIRAL, MOTIVO_MAO, TEXTO_ESCORE_ESPIRAL, formatarTempo, resumir, riscoNatural } from '../medico';
import { PREVALENCIAS, PREVALENCIA_PADRAO } from '../protocol';

const m = parseModels(JSON.parse(readFileSync(join(__dirname, '../../assets/models.json'), 'utf8')));
const MC = String(m.proveniencia.commit);

function visita(over: Partial<Visita>): Visita {
  return {
    ...novaVisita('X1', Date.UTC(2026, 10, 19, 12), 'id'), maior60: true, queixas: ['tremor', 'olfato'],
    consentimento: true, idade: 68, sexo: 1, mao: 'D', tempos: { elegibilidade: 30_000, livreto1: 125_400 }, ...over,
  };
}

/** Run the agent decision exactly as VisitaScreen does, then pass through the QR. */
function viaQr(over: Partial<Visita>) {
  let v = visita(over);
  let d: Decisao | null = decisaoExclusoes(v.exclusoes);
  if (d === null) {
    d = decisaoLivreto1(m, v);
    if (d === null) d = decisaoLivretos234(m, v);
  }
  v = { ...v, decisao: d };
  return { v, q: lerQr(montarQr(v, MC)) };
}

describe('resumo do modo médico', () => {
  test('livreto 1 decide sozinho: B1, sem livretos 2-4, coerente', () => {
    const lo = viaQr({ bk1: 2, exclusoes: [] });
    const r = resumir(m, lo.q);
    expect(r.modelo).toBe('b1');
    expect(r.p).toBeCloseTo(predictB1(m, 2, 68, 1), 15);
    expect(r.recomendacao).toBe('encaminhar');
    expect(r.coerente).toBe(true);
    expect(r.mesmoModelo).toBe(true);
    expect(r.alertas).toEqual([]);
    expect(r.livretos).toBe('livreto 1');
    expect(r.modulos.map((x) => x.selo)).toEqual(['completo', 'nao_coletado', 'nao_coletado']);
  });

  test('zona de dúvida: B4 com UPSIT-40 somado', () => {
    const bk1 = [...Array(11).keys()].find((b) => cascadeStep1(m, b, 68, 1).needsBooklets2to4)!;
    const { q } = viaQr({ bk1, bk234: [6, 7, 8], exclusoes: [] });
    const r = resumir(m, q);
    expect(r.modelo).toBe('b4');
    expect(r.upsit40).toBe(bk1 + 21);
    expect(r.p).toBeCloseTo(predictB4(m, bk1 + 21, 68, 1), 15);
    expect(r.livretos).toBe('livretos 1–4');
    expect(r.coerente).toBe(true);
  });

  test('exclusão permanente: encaminhar sem teste e sem risco', () => {
    const { q } = viaQr({ exclusoes: ['cirurgia'] });
    const r = resumir(m, q);
    expect(r.recomendacao).toBe('encaminhar');
    expect(r.p).toBeNull();
    expect(r.modulos[0].selo).toBe('nao_realizado');
    expect(r.livretos).toBe('nenhum');
    expect(r.coerente).toBe(true);
  });

  test('recomendação recalculada = saída do agente em toda a grade (livreto 1 0-10 x idade 60-95 x sexo)', () => {
    let n = 0;
    for (let bk1 = 0; bk1 <= 10; bk1++) for (let idade = 60; idade <= 95; idade += 5) for (const sexo of [0, 1] as const) {
      const { v, q } = viaQr({ bk1, idade, sexo, bk234: [5, 5, 5], exclusoes: [] });
      const r = resumir(m, q);
      expect(r.recomendacao === 'encaminhar' ? 'encaminhar' : 'reavaliar').toBe(v.decisao);
      expect(r.coerente).toBe(true);
      n++;
    }
    expect(n).toBe(11 * 8 * 2);
  });

  test('alertas: QR adulterado, outro modelo, cascata incompleta, QR sem teste', () => {
    const { q } = viaQr({ bk1: 2, exclusoes: [] });
    expect(resumir(m, { ...q, r: 'R' }).coerente).toBe(false);
    expect(resumir(m, { ...q, r: 'R' }).alertas.join()).toMatch(/difere/);
    expect(resumir(m, { ...q, mc: 'abc1234' }).mesmoModelo).toBe(false);
    const bk1 = [...Array(11).keys()].find((b) => cascadeStep1(m, b, 68, 1).needsBooklets2to4)!;
    const inc = resumir(m, { ...q, b1: bk1, b234: null });
    expect(inc.recomendacao).toBeNull();
    expect(inc.modulos[0].selo).toBe('parcial');
    expect(resumir(m, { ...q, b1: null, x: [] }).recomendacao).toBeNull();
  });

  test('tempos em ordem de tarefa e total', () => {
    const { q } = viaQr({ bk1: 2, exclusoes: [] });
    const r = resumir(m, q);
    expect(r.tempos.map((t) => t.tarefa)).toEqual(['elegibilidade', 'livreto1']);
    expect(r.tempoTotalSeg).toBe(30 + 125);
    expect(formatarTempo(155)).toBe('2 min 35 s');
  });

  test('queixas e exclusões em texto', () => {
    const { q } = viaQr({ exclusoes: ['cirurgia'] });
    const r = resumir(m, q);
    expect(r.queixas).toHaveLength(2);
    expect(r.exclusoes[0]).toMatch(/Cirurgia/);
  });
});

describe('risco em frequências naturais', () => {
  test('igual à correção de prior do núcleo e monótono na prevalência', () => {
    expect(PREVALENCIAS).toContain(PREVALENCIA_PADRAO);
    const p = 0.6;
    const pi = m.modelos.b1.pi_train;
    const xs = PREVALENCIAS.map((prev) => riscoNatural(p, pi, prev));
    xs.forEach((x, k) => {
      expect(x.p).toBe(priorCorrection(p, pi, PREVALENCIAS[k]));
      expect(x.count).toBe(Math.round(1000 * x.p));
      expect(x.outOf).toBe(1000);
    });
    for (let k = 1; k < xs.length; k++) expect(xs[k].p).toBeGreaterThan(xs[k - 1].p);
  });
  test('prevalência igual à do treino não muda P(PD)', () => {
    expect(riscoNatural(0.3, 0.73, 0.73).p).toBeCloseTo(0.3, 12);
  });
});

describe('espiral no QR e no modo médico', () => {
  const reg = (vel: number) => ({ duracao: 8.5, vel_media: vel, cv_vel: 0.41, rms_radial: 17.2, pot_tremor: 0.012,
    levantamentos: 0, escala: 1, tempoConfiavel: true });

  test('visita sem espiral: QR sem o campo e módulo "não coletado"', () => {
    const { q } = viaQr({ bk1: 2, exclusoes: [] });
    expect(q.e).toBeUndefined();
    const r = resumir(m, q);
    expect(r.modulos[1].selo).toBe('nao_coletado');
    expect(r.espiral).toBeNull();
  });

  test('duas mãos: completo, P(PD) só da direita, igual ao núcleo; QR curto', () => {
    const { v, q } = viaQr({ bk1: 2, exclusoes: [], espiral: { D: reg(680), E: reg(600) } });
    expect(montarQr(v, MC).length).toBeLessThan(600);
    const r = resumir(m, q);
    expect(r.modulos[1].selo).toBe('completo');
    expect(r.espiral!.pD).toBeCloseTo(predictSpiral(m, reg(680) as unknown as SpiralFeatures), 12);
    expect(r.modulos[1].detalhe).toMatch(/só com a mão direita/);
    // the spiral never changes the olfactory recommendation
    expect(r.recomendacao).toBe(resumir(m, { ...q, e: undefined }).recomendacao);
  });

  test('uma mão, nenhuma mão, canhoto', () => {
    const um = resumir(m, viaQr({ bk1: 2, exclusoes: [], espiral: { D: null, E: reg(600) } }).q);
    expect(um.modulos[1].selo).toBe('parcial');
    expect(um.espiral!.pD).toBeNull();
    const nenhum = resumir(m, viaQr({ bk1: 2, exclusoes: [], espiral: { D: null, E: null } }).q);
    expect(nenhum.modulos[1].selo).toBe('nao_realizado');
    const canhoto = resumir(m, viaQr({ bk1: 2, exclusoes: [], mao: 'E', espiral: { D: reg(680), E: reg(600) } }).q);
    expect(canhoto.espiral!.avisos.join()).toMatch(/mão esquerda/);
  });

  test('QR com espiral adulterada é rejeitado', () => {
    const { v } = viaQr({ bk1: 2, exclusoes: [], espiral: { D: reg(680), E: null } });
    const txt = montarQr(v, MC).replace(/"e":\{"D":\[[^\]]*\]/, '"e":{"D":[1,2]');
    expect(() => lerQr(txt)).toThrow(/espiral/);
  });
});

describe('voz no QR e no modo médico', () => {
  const rep = (f0: number) => ({ f0, jitter: 0.005, shimmer: 0.04, hnr: 20, sonoro: 0.95 });
  const voz = (n: number, ruido = -55, fm = 44100) => ({ reps: Array.from({ length: n }, (_, i) => rep(120 + i)), ruido_dbfs: ruido,
    fs: 44100, fs_medida: fm });

  test('sem voz: campo ausente e "não coletado"; null: "não realizado"', () => {
    expect(viaQr({ bk1: 2, exclusoes: [] }).q.vz).toBeUndefined();
    expect(resumir(m, viaQr({ bk1: 2, exclusoes: [] }).q).modulos[2].selo).toBe('nao_coletado');
    const q = viaQr({ bk1: 2, exclusoes: [], voz: null }).q;
    expect(q.vz).toBeNull();
    expect(resumir(m, q).modulos[2].selo).toBe('nao_realizado');
  });
  test('3 repetições: completo, mediana, sem escore; recomendação não muda', () => {
    const { v, q } = viaQr({ bk1: 2, exclusoes: [], voz: voz(3) });
    const r = resumir(m, q);
    expect(r.modulos[2].selo).toBe('completo');
    expect(r.modulos[2].detalhe).toMatch(/F0 121 Hz/);
    expect(r.modulos[2].detalhe).toMatch(/sem escore/);
    expect(r.recomendacao).toBe(resumir(m, { ...q, vz: undefined }).recomendacao);
    expect(montarQr(v, MC).length).toBeLessThan(700);
  });
  test('parcial, ruído alto e taxa divergente geram aviso', () => {
    const r = resumir(m, viaQr({ bk1: 2, exclusoes: [], voz: voz(2, -30, 43000) }).q);
    expect(r.modulos[2].selo).toBe('parcial');
    expect(r.modulos[2].detalhe).toMatch(/ruidoso/);
    expect(r.modulos[2].detalhe).toMatch(/taxa medida/);
  });
});

describe('escore exploratório da espiral (D22)', () => {
  const reg = (over: Record<string, number> = {}) => ({ duracao: 6.2, vel_media: 677, cv_vel: 0.4, rms_radial: 17.1, pot_tremor: 0.0053,
    levantamentos: 0, escala: 1, tempoConfiavel: true, ...over });
  const voz = { reps: [0, 1, 2].map((i) => ({ f0: 120 + i, jitter: 0.005, shimmer: 0.04, hnr: 20, sonoro: 0.95 })), ruido_dbfs: -55,
    fs: 44100, fs_medida: 44100 };

  test('mão direita presente: escore 0–100, contribuições e texto fixo', () => {
    const r = resumir(m, viaQr({ bk1: 2, exclusoes: [], espiral: { D: reg(), E: null } }).q);
    const e = r.espiral!.escore!;
    expect(e.calculado).toBe(true);
    if (e.calculado) {
      expect(e.escore).toBeGreaterThanOrEqual(0);
      expect(e.escore).toBeLessThanOrEqual(100);
      expect(e.contribuicoes).toHaveLength(4);
      expect(e.alertasForaFaixa).toEqual([]);
    }
    expect(TEXTO_ESCORE_ESPIRAL).toMatch(/58 pessoas.*28 com DP.*7 em estágio inicial.*apenas mão direita.*prevalência de 50%.*Não entra na recomendação/);
  });

  test('só traçado da mão esquerda: "não calculado" com o motivo; nenhuma mão: reprovado', () => {
    const esq = resumir(m, viaQr({ bk1: 2, exclusoes: [], espiral: { D: null, E: reg() } }).q).espiral!.escore!;
    expect(esq).toEqual({ calculado: false, motivo: MOTIVO_MAO });
    const nada = resumir(m, viaQr({ bk1: 2, exclusoes: [], espiral: { D: null, E: null } }).q).espiral!.escore!;
    expect(nada.calculado).toBe(false);
    expect(nada.calculado === false && nada.motivo).toMatch(/reprovado/);
  });

  test('canhoto (escreve com a esquerda) ou ambidestro: não calcula, mesmo com traçado da mão direita', () => {
    for (const mao of ['E', 'A'] as const) {
      const r = resumir(m, viaQr({ bk1: 2, exclusoes: [], mao, espiral: { D: reg(), E: reg() } }).q);
      expect(r.espiral!.escore).toEqual({ calculado: false, motivo: MOTIVO_MAO });
    }
    expect(MOTIVO_MAO).toBe('modelo treinado apenas com destros desenhando com a mão direita');
  });

  test('tempo não confiável (sem carimbo do evento) e QR antigo de 7 entradas: não calcula', () => {
    const r = resumir(m, viaQr({ bk1: 2, exclusoes: [], espiral: { D: reg({ tempoConfiavel: 0 as unknown as number }), E: null } }).q);
    const e = r.espiral!.escore!;
    expect(e.calculado).toBe(false);
    expect(e.calculado === false && e.motivo).toMatch(/tempo não confiável/);
    const { v } = viaQr({ bk1: 2, exclusoes: [], espiral: { D: reg(), E: null } });
    const antigo = montarQr(v, MC).replace(/("e":\{"D":\[[^\]]*),1\]/, '$1]');   // QR sem a 8ª entrada
    const q = lerQr(antigo);
    expect(q.e!.D).toHaveLength(7);
    const ra = resumir(m, q).espiral!.escore!;
    expect(ra.calculado === false && ra.motivo).toMatch(/tempo não confiável/);
  });

  test('medida fora dos percentis 1–99: número oculto, nome da medida e barras mantidas', () => {
    const e = resumir(m, viaQr({ bk1: 2, exclusoes: [], espiral: { D: reg({ rms_radial: 120 }), E: null } }).q).espiral!.escore!;
    expect(e.calculado).toBe(true);
    if (e.calculado) {
      expect(e.interpretavel).toBe(false);
      expect(e.alertasForaFaixa).toEqual(['desvio radial (px)']);
      expect(e.contribuicoes).toHaveLength(4);
    }
    const ok = resumir(m, viaQr({ bk1: 2, exclusoes: [], espiral: { D: reg(), E: null } }).q).espiral!.escore!;
    expect(ok.calculado && ok.interpretavel).toBe(true);
  });

  test('flag própria desligada: nenhum escore e o aviso antigo volta', () => {
    const off = { ...ESCORE_ESPIRAL, exibir_escore: false };
    const r = resumir(m, viaQr({ bk1: 2, exclusoes: [], espiral: { D: reg(), E: null } }).q, off);
    expect(r.espiral!.escore).toBeNull();
    expect(r.espiral!.avisos.join()).toMatch(/Exploratório/);
  });

  test('QR carrega as 5 medidas, nunca o escore; QR antigo (sem escore) continua válido', () => {
    const { v } = viaQr({ bk1: 2, exclusoes: [], espiral: { D: reg(), E: null } });
    const txt = montarQr(v, MC);
    expect(txt).not.toMatch(/escore/i);
    expect(lerQr(txt).e!.D).toHaveLength(8);
  });

  test('a recomendação é idêntica com e sem os módulos (voz, espiral e ambos), em todos os casos', () => {
    const casos: Partial<Visita>[] = [
      ...[...Array(11).keys()].map((b) => ({ bk1: b, exclusoes: [] as string[], ...(b >= 6 && b <= 8 ? { bk234: [7, 8, 8] as [number, number, number] } : {}) })),
      { bk1: 7, bk234: [7, 8, 8], exclusoes: [] }, { bk1: 7, bk234: [2, 2, 2], exclusoes: [] },
      { exclusoes: ['cirurgia'] }, { exclusoes: ['nunca'] }, { bk1: 3, exclusoes: [], mao: 'E' }, { bk1: 5, exclusoes: [], mao: 'A' },
    ];
    let n = 0;
    for (const c of casos) {
      const base = viaQr(c).q;
      const ref = resumir(m, base);
      for (const extra of [{ e: { D: reg(), E: reg() } }, { e: { D: null, E: reg() } }, { vz: voz }, { e: { D: reg({ rms_radial: 200 }), E: null }, vz: voz }]) {
        const q2 = { ...viaQr({ ...c, espiral: (extra as { e?: never }).e, voz: (extra as { vz?: never }).vz }).q };
        const r2 = resumir(m, q2);
        expect(r2.recomendacao).toBe(ref.recomendacao);
        expect(r2.motivo).toBe(ref.motivo);
        expect(r2.modelo).toBe(ref.modelo);
        expect(r2.p).toBe(ref.p);
        n++;
      }
    }
    expect(n).toBeGreaterThanOrEqual(60);
  });
});
