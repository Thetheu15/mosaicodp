/**
 * Doctor mode (etapa 5): everything shown after reading the agent's QR. Pure TypeScript (testable in Jest).
 * The probabilities are recomputed here from the raw scores in the QR; the recommendation comes ONLY from the
 * olfactory cascade (Phase 1 dispenses nobody, E8). Nothing is stored.
 */
import { cascadeStep1, cascadeStep2, naturalFrequency, priorCorrection, type ConformalSet, type Models } from '../core';
import { decisaoExclusoes, type QrPayload } from './flow';
import { EXCLUSOES, QUEIXAS } from './protocol';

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
}

const pct = (x: number) => `${(100 * x).toFixed(0)}%`;
const br = (x: number, d: number) => x.toFixed(d).replace('.', ',');

export function resumir(m: Models, q: QrPayload): Resumo {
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

  const fase1 = m.fase1.dispensa_olfato ? '' : ' Exploratório: a Fase 1 não dispensa ninguém do olfato (E8).';
  const modulos: Modulo[] = [
    olfato,
    { id: 'espiral', nome: 'Espiral (Fase 1)', selo: 'nao_coletado', detalhe: `Não coletada nesta versão do app.${fase1}` },
    { id: 'voz', nome: 'Voz (Fase 1)', selo: 'nao_coletado', detalhe: `Não coletada nesta versão; sem escore no app.${fase1}` },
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
  };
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
