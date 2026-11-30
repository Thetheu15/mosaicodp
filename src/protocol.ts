/**
 * Clinical protocol of the agent mode: eligibility, complaints, olfactory-test exclusions and the screen texts.
 *
 * PROVISIONAL: the preregistration (P2-P7) fixes the models and the cascade, but not the complaint list, the
 * exclusion list nor the consent text used in the field. Everything here is a reasonable default to be validated
 * with the supervisor; changing this file does not touch the models.
 */

export const IDADE_MINIMA = 60;

/** Complaints that make a person eligible (>= 1 required). Prodromal / early motor signs in plain language. */
export const QUEIXAS: ReadonlyArray<{ id: string; texto: string }> = [
  { id: 'tremor', texto: 'Tremor em mão, braço ou perna, em repouso' },
  { id: 'lentidao', texto: 'Ficou mais lento para se mexer, andar ou se vestir' },
  { id: 'rigidez', texto: 'Rigidez ou dor nos ombros/braços sem causa clara' },
  { id: 'marcha', texto: 'Passos mais curtos, arrasta os pés ou se desequilibra' },
  { id: 'escrita', texto: 'Letra ficou menor' },
  { id: 'olfato', texto: 'Perdeu o olfato (sente menos cheiros)' },
  { id: 'sono', texto: 'Fala, grita ou se debate dormindo (sonhos agitados)' },
  { id: 'intestino', texto: 'Intestino preso persistente' },
  { id: 'voz', texto: 'Voz mais baixa ou rosto menos expressivo' },
];

export type TipoExclusao = 'transitoria' | 'permanente';

/**
 * Conditions that invalidate the smell test today.
 *  - transitoria -> "Remarcar" (the visit is kept and the test is repeated later);
 *  - permanente  -> the smell test cannot be used; the person has >= 1 complaint, so the app refers
 *                   ("Encaminhar") instead of reassuring (no test = no evidence against PD).
 */
export const EXCLUSOES: ReadonlyArray<{ id: string; texto: string; tipo: TipoExclusao }> = [
  { id: 'gripe', texto: 'Gripe, resfriado ou nariz entupido agora', tipo: 'transitoria' },
  { id: 'rinite', texto: 'Crise de rinite ou sinusite agora', tipo: 'transitoria' },
  { id: 'covid', texto: 'COVID nos últimos 3 meses com perda de olfato', tipo: 'transitoria' },
  { id: 'fumou', texto: 'Fumou, comeu ou tomou café na última hora', tipo: 'transitoria' },
  { id: 'cirurgia', texto: 'Cirurgia no nariz ou trauma forte na cabeça', tipo: 'permanente' },
  { id: 'nunca', texto: 'Nunca sentiu cheiros (desde a infância)', tipo: 'permanente' },
];

export const CONSENTIMENTO = [
  'Este aplicativo é um protótipo de pesquisa e não faz diagnóstico.',
  'Vamos fazer um teste de cheiros (raspar e cheirar) que leva de 5 a 15 minutos.',
  'Não guardamos nome, documento nem endereço. Ao final, o resultado vira um código QR para o médico, e os dados são apagados do celular.',
  'A pessoa pode parar a qualquer momento, sem prejuízo no atendimento.',
];

export const AVISO = 'Protótipo de pesquisa — não é dispositivo médico';

/** Start-screen subtitle. */
export const SUBTITULO_INICIO = 'Apoio à triagem na atenção primária';

/** Safety text shown (agent and doctor) whenever the output is "Reavaliar em 12 meses". Display only: never changes the decision. */
export const AVISO_REAVALIAR = 'Um teste de olfato normal não exclui a doença de Parkinson. Queixas motoras (tremor, lentidão, rigidez) '
  + 'devem ser avaliadas pelo médico, independentemente deste resultado.';

/** Safety texts for one output (empty unless "reavaliar"). */
export function avisosDaSaida(d: string | null | undefined): string[] {
  return d === 'reavaliar' ? [AVISO_REAVALIAR] : [];
}

/**
 * Doctor mode: assumed prevalence of PD among the screened people (>= 60 years with >= 1 complaint), used only to
 * convert P(PD) into natural frequencies. PROVISIONAL (not in the preregistration); the doctor picks one.
 */
export const PREVALENCIAS: ReadonlyArray<number> = [0.01, 0.02, 0.05, 0.2];
export const PREVALENCIA_PADRAO = 0.02;

/**
 * Voice (Phase 1, no score). PROVISIONAL: protocol details not in the preregistration.
 *  - ambient noise measured for RUIDO_SEGUNDOS before recording; above RUIDO_ALERTA_DBFS the agent is warned (may go on);
 *  - VOZ_REPETICOES sustained /a/ of VOZ_SEGUNDOS each; VOZ_CORTE_S dropped at each end; at least VOZ_MINIMO_S analysed.
 */
export const RUIDO_SEGUNDOS = 3;
export const RUIDO_ALERTA_DBFS = -45;
export const VOZ_REPETICOES = 3;
export const VOZ_SEGUNDOS = 5;
export const VOZ_CORTE_S = 0.5;
export const VOZ_MINIMO_S = 2;
