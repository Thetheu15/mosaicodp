/**
 * Doctor mode (etapa 5): everything shown after reading the agent's QR. Pure TypeScript (testable in Jest).
 * The probabilities are recomputed here from the raw scores in the QR; the recommendation comes ONLY from the
 * olfactory cascade; voice, spiral and complaints are complementary evidence. Nothing is stored.
 */
import {
  cascadeStep1, cascadeStep2, deQr, vozDeQr, naturalFrequency, predictSpiral, priorCorrection, escoreEspiral, parseEscoreEspiral,
  type ConformalSet, type EscoreEspiral, type EspiralEscoreParams, type EspiralRegistro, type Models, type SpiralFeatures,
} from '../core';
import escoreRaw from '../assets/espiral_escore.json';
import { decisaoExclusoes, type QrPayload } from './flow';
import { EXCLUSOES, QUEIXAS, RUIDO_ALERTA_DBFS, VOZ_REPETICOES } from './protocol';

export type Selo = 'completo' | 'parcial' | 'nao_realizado' | 'nao_coletado';

export const SELO_TEXTO: Record<Selo, string> = {
  completo: 'completo',
  parcial: 'parcial',
  nao_realizado: 'não realizado',
  nao_coletado: 'não coletado',
};

export interface Modulo {
  id: 'olfato' | 'espiral' | 'voz';
  nome: string;
  selo: Selo;
  detalhe: string;
}

export type Recomendacao = 'encaminhar' | 'reavaliar';

export const RECOMENDACAO_TEXTO: Record<Recomendacao, string> = {
  encaminhar: 'Encaminhar para avaliação neurológica',
  reavaliar: 'Reavaliar em 12 meses',
};

export const TAREFA_TEXTO: Record<string, string> = {
  elegibilidade: 'Elegibilidade',
  consentimento: 'Consentimento',
  dados: 'Idade, sexo e mão',
  espiral_d: 'Espiral, mão direita',
  espiral_e: 'Espiral, mão esquerda',
  voz: 'Voz',
  exclusoes: 'Exclusões do teste de cheiro',
  livreto1: 'Livreto 1',
  livretos234: 'Livretos 2–4',
};

export interface Resumo {
  modulos: Modulo[];
  /** Model whose P(PD) is shown: B4 if booklets 2-4 were used, B1 otherwise; null when there was no smell test. */
  modelo: 'b1' | 'b4' | null;
  p: number | null; // P(PD) at the training prevalence of that model
  piTrain: number | null;
  pB1: number | null;
  conjunto: ConformalSet | null;
  pB4: number | null;
  upsit40: number | null;
  recomendacao: Recomendacao | null;
  motivo: string;
  /** Recomputed recommendation equals the agent's output in the QR. */
  coerente: boolean;
  /** QR made with the same models.json as this app. */
  mesmoModelo: boolean;
  alertas: string[];
  livretos: string;
  tempos: { tarefa: string; seg: number }[];
  tempoTotalSeg: number;
  queixas: string[];
  exclusoes: string[];
  /** Phase 1 spiral: exploratory P(PD) of the right hand (Zhu model, right hand only); never in the recommendation. */
  espiral: { pD: number | null; piTrain: number; avisos: string[]; escore: EscoreExibido | null } | null;
}

/** Exploratory spiral score (D22): shown, or "não calculado" with the reason. Never part of the recommendation. */
export type EscoreExibido =
  | ({ calculado: true; /** false = a measure is outside the base's 1st-99th percentile: the number is hidden */ interpretavel: boolean; alertasForaFaixa: string[] } & EscoreEspiral)
  | { calculado: false; motivo: string };

export const ESCORE_ESPIRAL: EspiralEscoreParams = parseEscoreEspiral(escoreRaw);

export const TEXTO_ESCORE_ESPIRAL = 'Modelo treinado em base pública chinesa com 58 pessoas (28 com DP, já diagnosticadas e medicadas; 7 em estágio inicial), '
  + 'apenas mão direita, sem validação externa. Escala ajustada para prevalência de 50%. Não entra na recomendação.';

const pct = (x: number) => `${(100 * x).toFixed(0)}%`;
const br = (x: number, d: number) => x.toFixed(d).replace('.', ',');

export function resumir(m: Models, q: QrPayload, esc: EspiralEscoreParams = ESCORE_ESPIRAL): Resumo {
  const alertas: string[] = [];
  let modelo: Resumo['modelo'] = null;
  let p: number | null = null;
  let pB1: number | null = null;
  let pB4: number | null = null;
  let conjunto: ConformalSet | null = null;
  let upsit40: number | null = null;
  let recomendacao: Recomendacao | null = null;
  let motivo = '';
  let olfato: Modulo;

  const exc = decisaoExclusoes(q.x);
  if (q.b1 === null) {
    olfato = { id: 'olfato', nome: 'Olfato (UPSIT)', selo: 'nao_realizado', detalhe: 'Teste de cheiro não aplicado.' };
    if (exc === 'encaminhar') {
      recomendacao = 'encaminhar';
      motivo = 'Há queixa e o teste de cheiro não pode ser usado (exclusão permanente): sem evidência contra PD.';
    } else {
      alertas.push('QR sem livreto 1 e sem exclusão permanente: não é possível recomendar.');
    }
  } else {
    const s1 = cascadeStep1(m, q.b1, q.i, q.s);
    pB1 = s1.p_b1;
    conjunto = s1.set;
    if (!s1.needsBooklets2to4) {
      modelo = 'b1';
      p = pB1;
      recomendacao = s1.positive ? 'encaminhar' : 'reavaliar';
      motivo = `Livreto 1: conjunto conformal ${s1.positive ? '{PD}' : '{HC}'} (α = ${br(m.conformal.alpha, 2)}); decidido sem os livretos 2–4.`;
      olfato = { id: 'olfato', nome: 'Olfato (UPSIT)', selo: 'completo',
        detalhe: `Livreto 1: ${q.b1}/10 acertos; cascata decidida no livreto 1.` };
      if (q.b234 !== null) alertas.push('O QR traz livretos 2–4, mas o livreto 1 já decidia: livretos 2–4 ignorados.');
    } else if (q.b234 === null) {
      olfato = { id: 'olfato', nome: 'Olfato (UPSIT)', selo: 'parcial',
        detalhe: `Livreto 1: ${q.b1}/10 acertos (zona de dúvida); livretos 2–4 ausentes.` };
      modelo = 'b1';
      p = pB1;
      alertas.push('Livreto 1 na zona de dúvida e livretos 2–4 ausentes: a cascata não terminou.');
    } else {
      upsit40 = q.b1 + q.b234[0] + q.b234[1] + q.b234[2];
      const s2 = cascadeStep2(m, upsit40, q.i, q.s);
      pB4 = s2.p_b4;
      modelo = 'b4';
      p = pB4;
      recomendacao = s2.positive ? 'encaminhar' : 'reavaliar';
      motivo = `Livreto 1 na zona de dúvida ({PD, HC}); UPSIT-40 = ${upsit40}: P(PD) ${s2.positive ? '≥' : '<'} limiar `
        + `${br(m.modelos.b4.youden_threshold, 3)} (Youden na validação).`;
      olfato = { id: 'olfato', nome: 'Olfato (UPSIT)', selo: 'completo',
        detalhe: `Livretos 1–4: ${q.b1} + ${q.b234.join(' + ')} = ${upsit40}/40 acertos.` };
    }
  }

  const coerente = recomendacao !== null && (recomendacao === 'encaminhar' ? 'E' : 'R') === q.r;
  if (recomendacao !== null && !coerente) {
    alertas.push('A saída mostrada ao agente difere da recalculada aqui. Confira a versão dos modelos.');
  }
  const mesmoModelo = q.mc === String(m.proveniencia.commit ?? '');
  if (!mesmoModelo) alertas.push(`QR gerado com outros modelos (${q.mc || '?'}); este app usa ${String(m.proveniencia.commit)}.`);

  const avisoVoz = m.fase1.dispensa_olfato ? ''
    : ' Exploratório: sem escore; não validado em dados pareados com o teste de olfato nem na população-alvo. Não entra na recomendação.';
  const avisoEspiral = m.fase1.dispensa_olfato ? ''
    : ' Exploratório: não entra na recomendação. Modelo de Zhu et al. 2025 (58 pessoas, PD em ON, H&Y 1–2,5), não validado na população-alvo.';
  const { modulo: espiralMod, espiral } = moduloEspiral(m, q, avisoEspiral, esc);
  const modulos: Modulo[] = [
    olfato,
    espiralMod,
    moduloVoz(q, avisoVoz),
  ];

  const tempos = Object.entries(q.t).map(([tarefa, seg]) => ({ tarefa, seg }));
  const ordem = Object.keys(TAREFA_TEXTO);
  tempos.sort((a, b) => idx(ordem, a.tarefa) - idx(ordem, b.tarefa));

  return {
    modulos, modelo, p, piTrain: modelo ? m.modelos[modelo].pi_train : null, pB1, conjunto, pB4, upsit40,
    recomendacao, motivo, coerente, mesmoModelo, alertas,
    livretos: q.b1 === null ? 'nenhum' : q.b234 === null ? 'livreto 1' : 'livretos 1–4',
    tempos, tempoTotalSeg: tempos.reduce((a, t) => a + t.seg, 0),
    queixas: q.q.map((id) => QUEIXAS.find((x) => x.id === id)?.texto ?? id),
    exclusoes: q.x.map((id) => EXCLUSOES.find((x) => x.id === id)?.texto ?? id),
    espiral,
  };
}

const fmt = (x: number, d: number) => x.toFixed(d).replace('.', ',');

function descreverMao(r: EspiralRegistro): string {
  return `${fmt(r.duracao, 1)} s, velocidade ${fmt(r.vel_media, 0)} px/s (CV ${fmt(r.cv_vel, 2)}), desvio radial `
    + `${fmt(r.rms_radial, 1)} px, tremor 4–7 Hz ${fmt(100 * r.pot_tremor, 1)}%, ${r.levantamentos} levantamento(s)`
    + (r.escala < 0.999 ? `, espiral em ${fmt(100 * r.escala, 0)}% do tamanho` : '');
}

function moduloEspiral(m: Models, q: QrPayload, fase1: string, esc: EspiralEscoreParams): { modulo: Modulo; espiral: Resumo['espiral'] } {
  const base = { id: 'espiral' as const, nome: 'Espiral (etapa de coleta)' };
  if (q.e === undefined) {
    return { modulo: { ...base, selo: 'nao_coletado', detalhe: `Não coletada nesta visita.${fase1}` }, espiral: null };
  }
  const d = q.e.D === null ? null : deQr(q.e.D);
  const e = q.e.E === null ? null : deQr(q.e.E);
  const linhas = [
    `Mão direita: ${d ? descreverMao(d) : 'não foi possível'}.`,
    `Mão esquerda: ${e ? descreverMao(e) + ' (sem escore: o modelo foi treinado só com a mão direita)' : 'não foi possível'}.`,
  ];
  // with the score block on screen, its fixed text already says that the module is exploratory and outside the recommendation
  const avisos = fase1.trim() === '' || esc.exibir_escore ? [] : [fase1.trim()];
  if (q.h === 'E') avisos.push('A pessoa escreve com a mão esquerda; no estudo, todos desenharam com a mão direita dominante.');
  if (d && d.escala < 0.999) avisos.push('Tela menor que a do estudo: variáveis em unidades relativas ao modelo da espiral.');
  const pD = d ? predictSpiral(m, d as unknown as SpiralFeatures) : null;
  const selo: Selo = d && e ? 'completo' : d || e ? 'parcial' : 'nao_realizado';
  return {
    modulo: { ...base, selo, detalhe: linhas.join(' ') },
    espiral: { pD, piTrain: m.modelos.espiral.pi_train, avisos, escore: escoreDaEspiral(esc, d, e !== null, q.h) },
  };
}

export const MOTIVO_MAO = 'modelo treinado apenas com destros desenhando com a mão direita';

function escoreDaEspiral(esc: EspiralEscoreParams, d: EspiralRegistro | null, temEsquerda: boolean, maoQueEscreve: string): EscoreExibido | null {
  if (!esc.exibir_escore) return null;
  // hand: the writing hand must be the right one AND the trace must be the right hand's
  if (maoQueEscreve !== 'D') return { calculado: false, motivo: MOTIVO_MAO };
  if (d === null) {
    return { calculado: false, motivo: temEsquerda ? MOTIVO_MAO : 'traçado da mão direita não realizado ou reprovado no controle de qualidade' };
  }
  if (d.tempoConfiavel !== true) {
    return { calculado: false, motivo: 'tempo não confiável (os pontos não têm o carimbo de tempo do evento de toque)' };
  }
  const r = escoreEspiral(esc, d);
  if (r === null) return { calculado: false, motivo: 'medida ausente' };
  return { calculado: true, interpretavel: r.foraDaFaixa.length === 0, ...r, alertasForaFaixa: r.foraDaFaixa.map((k) => esc.rotulos[k] ?? k) };
}

function idx(xs: string[], x: string): number {
  const i = xs.indexOf(x);
  return i < 0 ? xs.length : i;
}

/** Risk at an assumed prevalence, as "count in outOf people like this". */
export function riscoNatural(p: number, piTrain: number, prevalencia: number, n = 1000) {
  const pc = priorCorrection(p, piTrain, prevalencia);
  return { p: pc, ...naturalFrequency(pc, n), texto: `${pct(prevalencia)} de prevalência` };
}

export function formatarTempo(seg: number): string {
  return `${Math.floor(seg / 60)} min ${String(seg % 60).padStart(2, '0')} s`;
}

function moduloVoz(q: QrPayload, fase1: string): Modulo {
  const base = { id: 'voz' as const, nome: 'Voz (etapa de coleta)' };
  if (q.vz === undefined) return { ...base, selo: 'nao_coletado', detalhe: `Não coletada nesta visita.${fase1}` };
  if (q.vz === null) return { ...base, selo: 'nao_realizado', detalhe: `Não foi possível gravar.${fase1}` };
  const v = vozDeQr(q.vz);
  const med = (f: (r: typeof v.reps[number]) => number) => {
    const xs = v.reps.map(f).sort((a, b) => a - b);
    const n = xs.length;
    return n % 2 ? xs[(n - 1) / 2] : (xs[n / 2 - 1] + xs[n / 2]) / 2;
  };
  const avisos: string[] = [];
  if (v.ruido_dbfs > RUIDO_ALERTA_DBFS) avisos.push(`ambiente ruidoso (${fmt(v.ruido_dbfs, 0)} dBFS)`);
  if (Math.abs(v.fs_medida - v.fs) / v.fs > 0.01) avisos.push(`taxa medida ${v.fs_medida} Hz difere da declarada`);
  const detalhe = `Mediana de ${v.reps.length} “aaa”: F0 ${fmt(med((r) => r.f0), 0)} Hz, jitter ${fmt(100 * med((r) => r.jitter), 2)}%, `
    + `shimmer ${fmt(100 * med((r) => r.shimmer), 2)}%, HNR ${fmt(med((r) => r.hnr), 1)} dB. Ruído ${fmt(v.ruido_dbfs, 0)} dBFS; `
    + `${v.fs} Hz, 16 bits.${avisos.length ? ' ⚠ ' + avisos.join('; ') + '.' : ''}${fase1}`;
  return { ...base, selo: v.reps.length >= VOZ_REPETICOES ? 'completo' : 'parcial', detalhe };
}
