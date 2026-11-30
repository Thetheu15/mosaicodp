/**
 * One visit, step by step: eligibility -> consent -> age/sex/hand -> smell-test exclusions -> booklet 1 ->
 * (booklets 2-4 if the conformal set is uncertain) -> Encaminhar / Reavaliar em 12 meses / Remarcar -> QR -> erase.
 * Every change is saved locally; time per task is measured automatically.
 */
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Text, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import type { Models } from '../../core';
import {
  decisaoExclusoes, decisaoLivreto1, decisaoLivretos234, DECISAO_TEXTO, elegivel, idadeValida, montarQr, retomar, somarTempo,
  type Etapa, type Visita,
} from '../flow';
import { avisosDaSaida, CONSENTIMENTO, EXCLUSOES, IDADE_MINIMA, QUEIXAS } from '../protocol';
import { apagarVisita, salvarVisita } from '../storage';
import { Botao, Caixa, cores, Opcao, Placar, s, Tela, Texto } from '../ui';
import { EspiralScreen } from './EspiralScreen';
import { VozScreen } from './VozScreen';

const MEDIDAS: ReadonlyArray<Etapa> = [
  'elegibilidade', 'consentimento', 'dados', 'espiral_d', 'espiral_e', 'voz', 'exclusoes', 'livreto1', 'livretos234',
];

export function VisitaScreen({ inicial, modelos, onFechar }: { inicial: Visita; modelos: Models; onFechar: () => void }) {
  const [v, setV] = useState<Visita>(() => retomar(inicial));
  const inicio = useRef(Date.now());
  const [erro, setErro] = useState('');

  useEffect(() => {
    salvarVisita(v).catch(() => setErro('Não foi possível guardar a visita neste celular.'));
  }, [v]);

  useEffect(() => {
    const h = BackHandler.addEventListener('hardwareBackPress', () => {
      pausar();
      return true;
    });
    return () => h.remove();
  });

  /** Close the current task (adds its time) and move on. */
  const ir = (etapa: Etapa, patch: Partial<Visita> = {}) => {
    const agora = Date.now();
    setV((cur) => {
      const base = MEDIDAS.includes(cur.etapa) ? somarTempo(cur, cur.etapa, agora - inicio.current) : cur;
      return { ...base, ...patch, etapa };
    });
    inicio.current = agora;
    setErro('');
  };

  const pausar = () => {
    const agora = Date.now();
    const fechada = MEDIDAS.includes(v.etapa) ? somarTempo(v, v.etapa, agora - inicio.current) : v;
    salvarVisita(fechada).finally(onFechar);
  };

  const apagar = () => apagarVisita(v.id).finally(onFechar);
  const pausa = <Botao texto="Pausar e voltar à lista" tipo="secundario" onPress={pausar} />;
  const cron = MEDIDAS.includes(v.etapa) ? inicio.current : undefined;

  switch (v.etapa) {
    case 'elegibilidade':
      return (
        <Tela titulo={`Visita ${v.codigo}: elegibilidade`} cronometro={cron} rodape={<>
          <Botao texto="Continuar" desativado={v.maior60 === undefined}
            onPress={() => ir(elegivel(v) ? 'consentimento' : 'nao_elegivel')} />{pausa}</>}>
          <Texto>A pessoa tem {IDADE_MINIMA} anos ou mais?</Texto>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Opcao texto="Sim" marcado={v.maior60 === true} onPress={() => setV({ ...v, maior60: true })} /></View>
            <View style={{ flex: 1 }}><Opcao texto="Não" marcado={v.maior60 === false} onPress={() => setV({ ...v, maior60: false })} /></View>
          </View>
          <Texto>Queixas (marque todas que a pessoa relatar):</Texto>
          {QUEIXAS.map((q) => (
            <Opcao key={q.id} texto={q.texto} marcado={v.queixas.includes(q.id)}
              onPress={() => setV({ ...v, queixas: alternar(v.queixas, q.id) })} />
          ))}
        </Tela>
      );

    case 'nao_elegivel':
      return (
        <Tela titulo="Fora dos critérios" rodape={<Botao texto="Apagar e voltar à lista" onPress={apagar} />}>
          <Caixa><Texto>A triagem é para pessoas com {IDADE_MINIMA} anos ou mais e pelo menos uma queixa. Nenhum teste
            foi feito. Se surgir alguma queixa, a pessoa pode ser avaliada numa próxima visita.</Texto></Caixa>
        </Tela>
      );

    case 'consentimento':
      return (
        <Tela titulo="Consentimento" cronometro={cron} rodape={<>
          <Botao texto="A pessoa concorda" onPress={() => ir('dados', { consentimento: true })} />
          <Botao texto="Não concorda: apagar" tipo="perigo" onPress={apagar} /></>}>
          <Texto>Leia em voz alta:</Texto>
          <Caixa>{CONSENTIMENTO.map((t, i) => <Texto key={i}>{t}</Texto>)}</Caixa>
        </Tela>
      );

    case 'dados': {
      const ok = v.idade !== undefined && idadeValida(v.idade) && v.sexo !== undefined && v.mao !== undefined;
      return (
        <Tela titulo="Idade, sexo e mão" cronometro={cron} rodape={<>
          <Botao texto="Continuar" desativado={!ok} onPress={() => ir('espiral_d')} />{pausa}</>}>
          <Texto>Idade (anos)</Texto>
          <TextInput style={s.input} keyboardType="number-pad" accessibilityLabel="idade em anos"
            value={v.idade === undefined ? '' : String(v.idade)}
            onChangeText={(t) => { const n = parseInt(t.replace(/\D/g, '').slice(0, 3), 10); setV({ ...v, idade: Number.isNaN(n) ? undefined : n }); }} />
          {v.idade !== undefined && !idadeValida(v.idade) && (
            <Text style={{ color: cores.perigo }}>A idade deve ser de {IDADE_MINIMA} a 110 anos.</Text>)}
          <Texto>Sexo</Texto>
          <Linha>
            <Opcao texto="Feminino" marcado={v.sexo === 0} onPress={() => setV({ ...v, sexo: 0 })} />
            <Opcao texto="Masculino" marcado={v.sexo === 1} onPress={() => setV({ ...v, sexo: 1 })} />
          </Linha>
          <Texto>Mão com que escreve</Texto>
          <Linha>
            <Opcao texto="Direita" marcado={v.mao === 'D'} onPress={() => setV({ ...v, mao: 'D' })} />
            <Opcao texto="Esquerda" marcado={v.mao === 'E'} onPress={() => setV({ ...v, mao: 'E' })} />
            <Opcao texto="As duas" marcado={v.mao === 'A'} onPress={() => setV({ ...v, mao: 'A' })} />
          </Linha>
        </Tela>
      );
    }

    case 'espiral_d':
    case 'espiral_e': {
      const mao = v.etapa === 'espiral_d' ? 'D' : 'E';
      return (
        <EspiralScreen key={mao} mao={mao} modelos={modelos} cronometro={cron} pausa={pausa}
          onPronto={(r) => ir(mao === 'D' ? 'espiral_e' : 'voz', { espiral: { ...v.espiral, [mao]: r } })} />
      );
    }

    case 'voz':
      return <VozScreen cronometro={cron} pausa={pausa} onPronto={(r) => ir('exclusoes', { voz: r })} />;

    case 'exclusoes':
      return (
        <Tela titulo="Teste de cheiro: antes de começar" cronometro={cron} rodape={<>
          <Botao texto={v.exclusoes.length ? 'Continuar' : 'Nenhuma: começar o teste'} onPress={() => {
            const d = decisaoExclusoes(v.exclusoes);
            ir(d ? 'resultado' : 'livreto1', d ? { decisao: d } : {});
          }} />{pausa}</>}>
          <Texto>Marque o que se aplica hoje:</Texto>
          {EXCLUSOES.map((e) => (
            <Opcao key={e.id} texto={e.texto} marcado={v.exclusoes.includes(e.id)}
              onPress={() => setV({ ...v, exclusoes: alternar(v.exclusoes, e.id) })} />
          ))}
        </Tela>
      );

    case 'livreto1':
      return (
        <Livreto titulo="Livreto 1" cronometro={cron} pausa={pausa}
          instrucao="Aplique o livreto 1 (10 cheiros). Conte quantas respostas a pessoa acertou."
          onConfirmar={(n) => {
            const d = decisaoLivreto1(modelos, { ...v, bk1: n });
            ir(d ? 'resultado' : 'livretos234', d ? { bk1: n, decisao: d } : { bk1: n });
          }} />
      );

    case 'livretos234':
      return <Livretos234 cronometro={cron} pausa={pausa} onFim={(b) => {
        const d = decisaoLivretos234(modelos, { ...v, bk234: b });
        ir('resultado', { bk234: b, decisao: d });
      }} />;

    case 'resultado':
      return <Resultado v={v} modelos={modelos} onApagar={apagar} onLista={onFechar} />;
  }
  return null;
}

function Linha({ children }: { children: React.ReactNode[] }) {
  return <View style={{ flexDirection: 'row', gap: 8 }}>{children.map((c, i) => <View key={i} style={{ flex: 1 }}>{c}</View>)}</View>;
}

function alternar(xs: string[], id: string): string[] {
  return xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id];
}

function Livreto({ titulo, instrucao, onConfirmar, cronometro, pausa }: {
  titulo: string; instrucao: string; onConfirmar: (n: number) => void; cronometro?: number; pausa: React.ReactNode;
}) {
  const [n, setN] = useState<number | null>(null);
  const [conferindo, setConferindo] = useState(false);
  return (
    <Tela titulo={titulo} cronometro={cronometro} rodape={conferindo && n !== null ? <>
      <Caixa tom="aviso"><Texto>Confirma <Text style={{ fontWeight: '700' }}>{n} acertos</Text> no {titulo.toLowerCase()}?</Texto></Caixa>
      <Botao texto="Confirmar" onPress={() => onConfirmar(n)} />
      <Botao texto="Corrigir" tipo="secundario" onPress={() => setConferindo(false)} /></> : <>
      <Botao texto="Conferir" desativado={n === null} onPress={() => setConferindo(true)} />{pausa}</>}>
      <Texto>{instrucao}</Texto>
      <Texto suave>Acertos (0 a 10):</Texto>
      <Placar valor={n} onChange={(x) => { setN(x); setConferindo(false); }} />
    </Tela>
  );
}

function Livretos234({ onFim, cronometro, pausa }: {
  onFim: (b: [number, number, number]) => void; cronometro?: number; pausa: React.ReactNode;
}) {
  const [notas, setNotas] = useState<number[]>([]);
  const k = notas.length + 2;
  return (
    <Livreto key={k} titulo={`Livreto ${k}`} cronometro={cronometro} pausa={pausa}
      instrucao={`O resultado do livreto 1 ficou na zona de dúvida. Aplique o livreto ${k} (10 cheiros) e conte os acertos.`}
      onConfirmar={(n) => {
        const nv = [...notas, n];
        if (nv.length === 3) onFim([nv[0], nv[1], nv[2]]);
        else setNotas(nv);
      }} />
  );
}

function Resultado({ v, modelos, onApagar, onLista }: {
  v: Visita; modelos: Models; onApagar: () => void; onLista: () => void;
}) {
  const [confirmarApagar, setConfirmarApagar] = useState(false);
  const d = v.decisao!;
  if (d === 'remarcar') {
    return (
      <Tela titulo={DECISAO_TEXTO[d]} rodape={<Botao texto="Voltar à lista" onPress={onLista} />}>
        <Caixa tom="aviso"><Texto>O teste de cheiro não pode ser feito hoje. A visita fica guardada; ao reabrir, o teste
          recomeça das perguntas de antes do teste.</Texto></Caixa>
      </Tela>
    );
  }
  const qr = montarQr(v, String(modelos.proveniencia.commit ?? ''));
  return (
    <Tela titulo="Resultado" rodape={confirmarApagar ? <>
      <Caixa tom="aviso"><Texto>Depois de apagar, o QR não poderá ser mostrado de novo. O médico já leu o QR?</Texto></Caixa>
      <Botao texto="Sim, apagar os dados" tipo="perigo" onPress={onApagar} />
      <Botao texto="Ainda não" tipo="secundario" onPress={() => setConfirmarApagar(false)} /></> : <>
      <Botao texto="QR lido: apagar os dados" onPress={() => setConfirmarApagar(true)} />
      <Botao texto="Voltar à lista (manter)" tipo="secundario" onPress={onLista} /></>}>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Text style={{ fontSize: 30, fontWeight: '800', color: d === 'encaminhar' ? cores.primaria : cores.ok, textAlign: 'center' }}
          accessibilityRole="header">{DECISAO_TEXTO[d]}</Text>
        <Texto suave>{d === 'encaminhar' ? 'Levar este QR à consulta na UBS.' : 'Nova visita de triagem em 12 meses, ou antes se surgir queixa nova.'}</Texto>
      </View>
      {avisosDaSaida(d).map((a) => <Caixa key={a} tom="aviso"><Texto>{a}</Texto></Caixa>)}
      <View style={{ alignItems: 'center', padding: 16, backgroundColor: '#FFFFFF', borderRadius: 12 }}>
        <QRCode value={qr} size={260} ecl="M" />
      </View>
      <Texto suave>O QR não tem nome nem código da visita.</Texto>
    </Tela>
  );
}
