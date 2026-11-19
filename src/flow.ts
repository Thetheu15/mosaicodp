/**
 * Agent-mode visit: data, step order, decision and the anonymous QR payload. Pure TypeScript (testable in Jest).
 * The agent only ever sees one of three outputs: Encaminhar / Reavaliar em 12 meses / Remarcar.
 */
import {
  cascadeStep1, cascadeStep2, deQr, paraQr, vozDeQr, vozParaQr, type EspiralQr, type EspiralRegistro, type Models, type VozQr,
  type VozRegistro,
} from '../core';
import { EXCLUSOES, IDADE_MINIMA } from './protocol';

export type Etapa =
  | 'elegibilidade' | 'consentimento' | 'dados' | 'espiral_d' | 'espiral_e' | 'voz' | 'exclusoes' | 'livreto1' | 'livretos234' | 'resultado'
  | 'nao_elegivel';

export type Decisao = 'encaminhar' | 'reavaliar' | 'remarcar';

export const DECISAO_TEXTO: Record<Decisao, string> = {
  encaminhar: 'Encaminhar',
  reavaliar: 'Reavaliar em 12 meses',
  remarcar: 'Remarcar',
};

export interface Visita {
  id: string;
  codigo: string; // short local code chosen by the agent; never a name
  criadoEm: number; // epoch ms
  etapa: Etapa;
  maior60?: boolean;
  queixas: string[];
  consentimento?: boolean;
  idade?: number;
  sexo?: 0 | 1; // 1 = masculino, 0 = feminino (models.json)
  mao?: 'D' | 'E' | 'A'; // dominant hand: direita / esquerda / ambidestra (not used by the smell models)
  /** Phase 1 spiral per hand (D = right, E = left); null = could not be done. Exploratory: never changes the decision (E8). */
  espiral?: { D?: EspiralRegistro | null; E?: EspiralRegistro | null };
  /** Phase 1 voice (3 sustained /a/); null = could not be done. No score (specification). */
  voz?: VozRegistro | null;
  exclusoes: string[];
  bk1?: number;
  bk234?: [number, number, number];
  decisao?: Decisao;
  tempos: Record<string, number>; // ms spent per task (accumulated)
}

export function novaVisita(codigo: string, agora: number, id: string): Visita {
  return { id, codigo, criadoEm: agora, etapa: 'elegibilidade', queixas: [], exclusoes: [], tempos: {} };
}

export const pinValido = (p: string) => /^\d{4,8}$/.test(p);
export const codigoValido = (c: string) => /^[A-Za-z0-9-]{2,12}$/.test(c);

/** A rescheduled visit restarts at the exclusions (the earlier answers are kept). */
export function retomar(v: Visita): Visita {
  return v.decisao === 'remarcar' ? { ...v, etapa: 'exclusoes', exclusoes: [], decisao: undefined } : v;
}

export const elegivel = (v: Visita) => v.maior60 === true && v.queixas.length >= 1;

export function idadeValida(idade: number): boolean {
  return Number.isInteger(idade) && idade >= IDADE_MINIMA && idade <= 110;
}

export function livretoValido(n: number): boolean {
  return Number.isInteger(n) && n >= 0 && n <= 10;
}

/** Exclusion outcome: null = none (test goes on). Any transient exclusion reschedules first. */
export function decisaoExclusoes(ids: string[]): Decisao | null {
  const tipos = ids.map((id) => EXCLUSOES.find((e) => e.id === id)?.tipo);
  if (tipos.includes('transitoria')) return 'remarcar';
  if (tipos.includes('permanente')) return 'encaminhar';
  return null;
}

/** After booklet 1: a decision, or null when the conformal set is uncertain (booklets 2-4 needed). */
export function decisaoLivreto1(m: Models, v: Visita): Decisao | null {
  const s = cascadeStep1(m, req(v.bk1, 'bk1'), req(v.idade, 'idade'), req(v.sexo, 'sexo'));
  if (s.needsBooklets2to4) return null;
  return s.positive ? 'encaminhar' : 'reavaliar';
}

export function decisaoLivretos234(m: Models, v: Visita): Decisao {
  const b = req(v.bk234, 'bk234');
  const s = cascadeStep2(m, req(v.bk1, 'bk1') + b[0] + b[1] + b[2], req(v.idade, 'idade'), req(v.sexo, 'sexo'));
  return s.positive ? 'encaminhar' : 'reavaliar';
}

function req<T>(x: T | undefined, nome: string): T {
  if (x === undefined) throw new Error(`visita sem ${nome}`);
  return x;
}

// ---------------- QR ----------------

export const QR_PREFIXO = 'TPD1:';

/** Anonymous payload: no code, no name, no visit id; date only to the day. Raw scores so the doctor recomputes. */
export interface QrPayload {
  v: 1;
  mc: string; // models.json provenance commit
  d: string; // visit date YYYY-MM-DD
  i: number; // age
  s: 0 | 1;
  h: 'D' | 'E' | 'A';
  q: string[]; // complaints
  x: string[]; // exclusions
  b1: number | null;
  b234: [number, number, number] | null;
  r: 'E' | 'R'; // Encaminhar / Reavaliar (Remarcar never produces a QR)
  t: Record<string, number>; // seconds per task
  e?: { D: EspiralQr | null; E: EspiralQr | null }; // Phase 1 spiral features per hand (absent = not collected)
  vz?: VozQr | null; // Phase 1 voice (absent = not collected; null = could not be done)
}

export function montarQr(v: Visita, modelCommit: string): string {
  if (v.decisao !== 'encaminhar' && v.decisao !== 'reavaliar') throw new Error('QR só para Encaminhar/Reavaliar');
  const p: QrPayload = {
    v: 1,
    mc: modelCommit,
    d: new Date(v.criadoEm).toISOString().slice(0, 10),
    i: req(v.idade, 'idade'),
    s: req(v.sexo, 'sexo'),
    h: req(v.mao, 'mao'),
    q: v.queixas,
    x: v.exclusoes,
    b1: v.bk1 ?? null,
    b234: v.bk234 ?? null,
    r: v.decisao === 'encaminhar' ? 'E' : 'R',
    t: Object.fromEntries(Object.entries(v.tempos).map(([k, ms]) => [k, Math.round(ms / 1000)])),
  };
  if (v.espiral) {
    const h = (r: EspiralRegistro | null | undefined) => (r ? paraQr(r) : null);
    p.e = { D: h(v.espiral.D), E: h(v.espiral.E) };
  }
  if (v.voz !== undefined) p.vz = v.voz ? vozParaQr(v.voz) : null;
  return QR_PREFIXO + JSON.stringify(p);
}

export function lerQr(texto: string): QrPayload {
  if (!texto.startsWith(QR_PREFIXO)) throw new Error('QR não é do app de triagem');
  const p = JSON.parse(texto.slice(QR_PREFIXO.length)) as QrPayload;
  if (p.v !== 1) throw new Error('versão do QR desconhecida');
  if (!idadeValida(p.i) || (p.s !== 0 && p.s !== 1)) throw new Error('QR com dados inválidos');
  if (p.b1 !== null && !livretoValido(p.b1)) throw new Error('QR com livreto 1 inválido');
  if (p.b234 !== null && (p.b234.length !== 3 || !p.b234.every(livretoValido))) throw new Error('QR com livretos inválidos');
  if (p.e !== undefined) {
    if (typeof p.e !== 'object' || p.e === null) throw new Error('QR com espiral inválida');
    for (const k of ['D', 'E'] as const) if (p.e[k] !== null) deQr(p.e[k]);
  }
  if (p.vz !== undefined && p.vz !== null) vozDeQr(p.vz);
  return p;
}

/** Add the time spent on a task (the app calls this when the agent leaves a step). */
export function somarTempo(v: Visita, tarefa: string, ms: number): Visita {
  return { ...v, tempos: { ...v.tempos, [tarefa]: (v.tempos[tarefa] ?? 0) + Math.max(0, ms) } };
}
