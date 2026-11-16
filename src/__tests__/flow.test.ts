/** Agent-mode flow: eligibility, exclusions, cascade decisions, anonymous QR, timers. */
import { readFileSync } from 'fs';
import { join } from 'path';
import { cascadeStep1, cascadeStep2, parseModels } from '../../core';
import {
  codigoValido, decisaoExclusoes, decisaoLivreto1, decisaoLivretos234, elegivel, idadeValida, lerQr, montarQr,
  novaVisita, pinValido, QR_PREFIXO, retomar, somarTempo, type Visita,
} from '../flow';
import { EXCLUSOES } from '../protocol';

const m = parseModels(JSON.parse(readFileSync(join(__dirname, '../../assets/models.json'), 'utf8')));
const base = (): Visita => ({
  ...novaVisita('RUA12-34', Date.UTC(2026, 10, 16, 14, 30), 'id-secreto-123'),
  maior60: true, queixas: ['tremor'], consentimento: true, idade: 67, sexo: 1, mao: 'D',
});

describe('elegibilidade', () => {
  test('>= 60 anos e >= 1 queixa', () => {
    expect(elegivel(base())).toBe(true);
    expect(elegivel({ ...base(), queixas: [] })).toBe(false);
    expect(elegivel({ ...base(), maior60: false })).toBe(false);
    expect(elegivel({ ...base(), maior60: undefined })).toBe(false);
  });
  test('idade, livreto, PIN e código', () => {
    expect([59, 60, 110, 111, 65.5].map(idadeValida)).toEqual([false, true, true, false, false]);
    expect(['1234', '12345678', '123', '123456789', '12a4'].map(pinValido)).toEqual([true, true, false, false, false]);
    expect(['A1', 'RUA12-34', 'A', 'MARIA SILVA', 'ABCDEFGHIJKLM'].map(codigoValido))
      .toEqual([true, true, false, false, false]);
  });
});

describe('exclusões do teste de cheiro', () => {
  const ids = (t: string) => EXCLUSOES.filter((e) => e.tipo === t).map((e) => e.id);
  test('nenhuma -> segue para o livreto 1', () => expect(decisaoExclusoes([])).toBeNull());
  test('transitória -> Remarcar', () => ids('transitoria').forEach((id) => expect(decisaoExclusoes([id])).toBe('remarcar')));
  test('permanente -> Encaminhar', () => ids('permanente').forEach((id) => expect(decisaoExclusoes([id])).toBe('encaminhar')));
  test('transitória + permanente -> Remarcar primeiro', () =>
    expect(decisaoExclusoes([ids('permanente')[0], ids('transitoria')[0]])).toBe('remarcar'));
  test('Remarcar recomeça nas exclusões e mantém os dados', () => {
    const r = retomar({ ...base(), etapa: 'resultado', exclusoes: ['gripe'], decisao: 'remarcar' });
    expect(r).toMatchObject({ etapa: 'exclusoes', exclusoes: [], decisao: undefined, idade: 67, sexo: 1 });
    const e = { ...base(), etapa: 'resultado' as const, decisao: 'encaminhar' as const };
    expect(retomar(e)).toBe(e);
  });
});

describe('cascada olfatória = núcleo (E4)', () => {
  test('livreto 1 segue cascadeStep1 em toda a grade; as três saídas ocorrem', () => {
    const vistos = new Set<string>();
    for (let bk1 = 0; bk1 <= 10; bk1++) for (let idade = 60; idade <= 95; idade++) for (const sexo of [0, 1] as const) {
      const d = decisaoLivreto1(m, { ...base(), bk1, idade, sexo });
      const s = cascadeStep1(m, bk1, idade, sexo);
      expect(d).toBe(s.needsBooklets2to4 ? null : s.positive ? 'encaminhar' : 'reavaliar');
      vistos.add(String(d));
    }
    expect([...vistos].sort()).toEqual(['encaminhar', 'null', 'reavaliar']);
  });
  test('livretos 2-4: UPSIT-40 = soma dos quatro livretos', () => {
    for (const b of [[0, 0, 0], [10, 10, 10], [5, 6, 7], [3, 9, 1]] as [number, number, number][]) {
      const v = { ...base(), bk1: 6, bk234: b };
      const s = cascadeStep2(m, 6 + b[0] + b[1] + b[2], 67, 1);
      expect(decisaoLivretos234(m, v)).toBe(s.positive ? 'encaminhar' : 'reavaliar');
    }
  });
  test('monotonia: mais acertos nunca aumenta o encaminhamento', () => {
    const rank = { encaminhar: 2, null: 1, reavaliar: 0 } as const;
    for (let idade = 60; idade <= 95; idade++) for (const sexo of [0, 1] as const) {
      let prev = 3;
      for (let bk1 = 0; bk1 <= 10; bk1++) {
        const r = rank[String(decisaoLivreto1(m, { ...base(), bk1, idade, sexo })) as keyof typeof rank];
        expect(r).toBeLessThanOrEqual(prev);
        prev = r;
      }
    }
  });
  test('sem idade ou sexo -> erro (nunca decide com dado faltante)', () => {
    expect(() => decisaoLivreto1(m, { ...base(), bk1: 5, idade: undefined })).toThrow();
  });
});

describe('QR anônimo', () => {
  const v: Visita = { ...base(), bk1: 6, bk234: [7, 5, 8], decisao: 'reavaliar',
    tempos: { livreto1: 241_400, exclusoes: 30_600 } };
  const qr = montarQr(v, '2b4aa90');
  test('ida e volta', () => {
    expect(qr.startsWith(QR_PREFIXO)).toBe(true);
    expect(lerQr(qr)).toEqual({ v: 1, mc: '2b4aa90', d: '2026-11-16', i: 67, s: 1, h: 'D', q: ['tremor'], x: [],
      b1: 6, b234: [7, 5, 8], r: 'R', t: { livreto1: 241, exclusoes: 31 } });
  });
  test('sem código, id ou horário da visita', () => {
    expect(qr).not.toContain('RUA12');
    expect(qr).not.toContain('id-secreto');
    expect(qr).not.toContain('14:30');
  });
  test('cabe folgado num QR (< 400 caracteres)', () => {
    const grande = montarQr({ ...v, queixas: ['tremor', 'lentidao', 'rigidez', 'marcha', 'escrita', 'olfato', 'sono',
      'intestino', 'voz'], exclusoes: ['cirurgia', 'nunca'],
      tempos: Object.fromEntries(['elegibilidade', 'consentimento', 'dados', 'exclusoes', 'livreto1', 'livretos234']
        .map((k) => [k, 999_000])) }, '2b4aa90');
    expect(grande.length).toBeLessThan(400);
  });
  test('Remarcar ou sem decisão não gera QR', () => {
    expect(() => montarQr({ ...v, decisao: 'remarcar' }, 'x')).toThrow();
    expect(() => montarQr({ ...v, decisao: undefined }, 'x')).toThrow();
  });
  test('QR inválido é rejeitado', () => {
    expect(() => lerQr('{"v":1}')).toThrow('não é do app');
    expect(() => lerQr(qr.replace('"v":1', '"v":2'))).toThrow('versão');
    expect(() => lerQr(qr.replace('"i":67', '"i":40'))).toThrow('inválidos');
    expect(() => lerQr(qr.replace('"b1":6', '"b1":11'))).toThrow('livreto 1');
    expect(() => lerQr(qr.replace('[7,5,8]', '[7,5]'))).toThrow('livretos');
  });
});

test('cronômetro acumula por tarefa e ignora tempo negativo', () => {
  let v = somarTempo(base(), 'livreto1', 1000);
  v = somarTempo(v, 'livreto1', 2500);
  v = somarTempo(v, 'dados', -50);
  expect(v.tempos).toEqual({ livreto1: 3500, dados: 0 });
});
