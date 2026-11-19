/**
 * Phase 1 voice (etapa 3/4): ambient-noise meter, then 3 sustained /a/ of 5 s each. Raw 16-bit PCM in memory only
 * (never AAC, never written to disk); F0, jitter, shimmer and HNR per repetition. No score in the app; the agent sees
 * only quality messages (E8: Phase 1 dispenses nobody).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { Acumulador, analisarRepeticao, arredondarVoz, dbfs, type VozRegistro, type VozRepeticao } from '../../core';
import { useMicrofone } from '../microfone';
import {
  RUIDO_ALERTA_DBFS, RUIDO_SEGUNDOS, VOZ_CORTE_S, VOZ_MINIMO_S, VOZ_REPETICOES, VOZ_SEGUNDOS,
} from '../protocol';
import { Botao, Caixa, cores, Tela, Texto } from '../ui';

type Fase = 'inicio' | 'ruido' | 'ruido_ok' | 'pronto' | 'gravando';

export function VozScreen({ onPronto, cronometro, pausa }: {
  onPronto: (r: VozRegistro | null) => void; cronometro?: number; pausa: ReactNode;
}) {
  const [fase, setFase] = useState<Fase>('inicio');
  const [nivel, setNivel] = useState(-90);
  const [ruido, setRuido] = useState<number | null>(null);
  const [reps, setReps] = useState<VozRepeticao[]>([]);
  const [erro, setErro] = useState('');
  const [resta, setResta] = useState(0);
  const acc = useRef<Acumulador | null>(null);
  const taxas = useRef<{ fs: number; fm: number[] }>({ fs: 0, fm: [] });
  const ligado = useRef(false);

  const mic = useMicrofone((x, fs, t) => {
    setNivel(dbfs(x));
    acc.current?.add(x, fs, t);
  });

  useEffect(() => () => { if (ligado.current) mic.parar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Collect `seg` seconds into a fresh accumulator; resolves with it. */
  const coletar = (seg: number) => new Promise<Acumulador>((resolve) => {
    const a = new Acumulador();
    acc.current = a;
    setResta(seg);
    const t0 = Date.now();
    const iv = setInterval(() => {
      const passou = (Date.now() - t0) / 1000;
      setResta(Math.max(0, Math.ceil(seg - passou)));
      if (a.segundos >= seg) {
        clearInterval(iv);
        acc.current = null;
        resolve(a);
      }
    }, 100);
  });

  const medirRuido = async () => {
    setErro('');
    try {
      if (!ligado.current) {
        taxas.current.fs = await mic.iniciar();
        ligado.current = true;
      }
    } catch (e) {
      return setErro(e instanceof Error ? e.message : 'Não foi possível abrir o microfone.');
    }
    setFase('ruido');
    const a = await coletar(RUIDO_SEGUNDOS);
    setRuido(dbfs(a.juntar()));
    setFase('ruido_ok');
  };

  const gravar = async () => {
    setErro('');
    setFase('gravando');
    const a = await coletar(VOZ_SEGUNDOS);
    setFase('pronto');
    try {
      const r = analisarRepeticao(a.juntar(), a.fs, VOZ_CORTE_S, VOZ_MINIMO_S);
      taxas.current.fm.push(a.taxaMedida());
      const nv = [...reps, r];
      setReps(nv);
      if (nv.length === VOZ_REPETICOES) terminar(nv);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Gravação inválida. Repita.');
    }
  };

  const terminar = (nv: VozRepeticao[]) => {
    mic.parar();
    ligado.current = false;
    const fm = taxas.current.fm;
    onPronto(arredondarVoz({ reps: nv, ruido_dbfs: ruido ?? NaN, fs: taxas.current.fs,
      fs_medida: fm.reduce((s, v) => s + v, 0) / fm.length }));
  };

  const desistir = () => {
    if (ligado.current) mic.parar();
    ligado.current = false;
    onPronto(null);
  };

  const k = reps.length + 1;
  const ruidoso = ruido !== null && ruido > RUIDO_ALERTA_DBFS;
  const ocupado = fase === 'ruido' || fase === 'gravando';

  if (!mic.disponivel) {
    return (
      <Tela titulo="Voz" cronometro={cronometro} rodape={<><Botao texto="Continuar sem a voz" onPress={desistir} />{pausa}</>}>
        <Caixa tom="aviso"><Texto>A gravação de voz não está disponível neste aparelho ou nesta versão do app.</Texto></Caixa>
      </Tela>
    );
  }

  return (
    <Tela titulo="Voz: “aaa” sustentado" cronometro={cronometro} rodape={<>
      {erro !== '' && <Text style={{ color: cores.perigo, fontSize: 16 }}>{erro}</Text>}
      {fase === 'inicio' && <Botao texto="Medir o ruído do ambiente" onPress={medirRuido} />}
      {fase === 'ruido_ok' && <>
        <Botao texto="Começar as gravações" onPress={() => setFase('pronto')} />
        <Botao texto="Medir o ruído de novo" tipo="secundario" onPress={medirRuido} /></>}
      {fase === 'pronto' && <Botao texto={`Gravar “aaa” (${k} de ${VOZ_REPETICOES})`} onPress={gravar} />}
      {!ocupado && <Botao texto="Não foi possível gravar a voz" tipo="secundario" onPress={desistir} />}
      {!ocupado && pausa}</>}>
      <Texto>
        {fase === 'inicio' && 'Escolha o lugar mais silencioso da casa (TV e rádio desligados). Primeiro o app mede o ruído por 3 segundos, em silêncio.'}
        {fase === 'ruido' && `Silêncio, por favor… ${resta} s`}
        {fase === 'ruido_ok' && (ruidoso ? 'O ambiente está barulhento. Se possível, procure um lugar mais silencioso e meça de novo.'
          : 'Ambiente silencioso o bastante.')}
        {fase === 'pronto' && `Segure o celular a um palmo da boca. Peça para respirar fundo e dizer “aaaa” contínuo, num tom confortável, até o app parar (${VOZ_SEGUNDOS} s).`}
        {fase === 'gravando' && `Gravando… ${resta} s`}
      </Texto>
      <Medidor db={nivel} ativo={ocupado || ligado.current} />
      {ruido !== null && <Texto suave>Ruído do ambiente: {ruido.toFixed(0)} dBFS {ruidoso ? '(alto)' : '(ok)'}</Texto>}
      <Texto suave>Gravações aceitas: {reps.length} de {VOZ_REPETICOES}</Texto>
    </Tela>
  );
}

/** Live level bar from -80 to 0 dBFS. */
function Medidor({ db, ativo }: { db: number; ativo: boolean }) {
  const frac = ativo ? Math.max(0, Math.min(1, (db + 80) / 80)) : 0;
  const cor = db > -10 ? cores.perigo : db > RUIDO_ALERTA_DBFS ? cores.aviso : cores.ok;
  return (
    <View accessibilityLabel={`nível do som ${ativo ? db.toFixed(0) : '—'} dBFS`}
      style={{ height: 22, borderRadius: 11, backgroundColor: cores.borda, overflow: 'hidden' }}>
      <View style={{ width: `${frac * 100}%`, height: '100%', backgroundColor: cor }} />
    </View>
  );
}
