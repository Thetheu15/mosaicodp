/**
 * Doctor mode: read the agent's QR (expo-camera) -> summary per module with status badges -> risk in natural
 * frequencies with a prevalence selector -> recommendation from the olfactory cascade only -> visit time and booklets.
 * The QR content stays in memory only; nothing is stored.
 */
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import type { Models } from '../../core';
import { lerQr } from '../flow';
import {
  formatarTempo, RECOMENDACAO_TEXTO, resumir, riscoNatural, SELO_TEXTO, TAREFA_TEXTO, type Resumo, type Selo,
} from '../medico';
import { PREVALENCIAS, PREVALENCIA_PADRAO } from '../protocol';
import { Botao, Caixa, cores, s, Tela, Texto } from '../ui';

export function MedicoScreen({ modelos, onVoltar, onSobre }: { modelos: Models; onVoltar: () => void; onSobre: () => void }) {
  const [r, setR] = useState<{ resumo: Resumo; idade: number; sexo: 0 | 1; data: string } | null>(null);
  const [erro, setErro] = useState('');

  const ler = (texto: string) => {
    try {
      const q = lerQr(texto.trim());
      setErro('');
      setR({ resumo: resumir(modelos, q), idade: q.i, sexo: q.s, data: q.d });
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'QR inválido');
      return false;
    }
  };

  if (r) return <ResumoTela {...r} onOutro={() => setR(null)} onVoltar={onVoltar} onSobre={onSobre} />;
  return <Leitor onLer={ler} erro={erro} onVoltar={onVoltar} />;
}

function Leitor({ onLer, erro, onVoltar }: { onLer: (t: string) => boolean; erro: string; onVoltar: () => void }) {
  const [perm, pedir] = useCameraPermissions();
  const [colado, setColado] = useState('');
  const ocupado = useRef(false);

  return (
    <Tela titulo="Modo médico: ler QR" rodape={<Botao texto="Voltar" tipo="secundario" onPress={onVoltar} />}>
      {perm?.granted ? (
        <View style={{ height: 320, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' }}>
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              if (ocupado.current) return;
              ocupado.current = true;
              if (!onLer(data)) setTimeout(() => { ocupado.current = false; }, 1500);
            }} />
        </View>
      ) : (
        <Caixa>
          <Texto>{perm && !perm.canAskAgain ? 'A câmera foi negada. Libere nas configurações do Android ou cole o texto do QR abaixo.'
            : 'O app precisa da câmera só para ler o QR. Nada é gravado.'}</Texto>
          {(!perm || perm.canAskAgain) && <Botao texto="Permitir a câmera" onPress={() => { pedir(); }} />}
        </Caixa>
      )}
      <Texto suave>Aponte a câmera para o QR mostrado no celular do agente.</Texto>
      {erro !== '' && <Text style={{ color: cores.perigo, fontSize: 16 }}>{erro}</Text>}
      <Caixa>
        <Texto suave>Sem câmera (versão web ou demonstração): cole o texto do QR.</Texto>
        <TextInput style={[s.input, { fontSize: 14, minHeight: 80 }]} multiline value={colado} onChangeText={setColado}
          placeholder="TPD1:{…}" autoCapitalize="none" autoCorrect={false} accessibilityLabel="texto do QR" />
        <Botao texto="Ler texto" tipo="secundario" desativado={colado.trim() === ''} onPress={() => onLer(colado)} />
      </Caixa>
    </Tela>
  );
}

const COR_SELO: Record<Selo, string> = { completo: cores.ok, parcial: cores.aviso, nao_realizado: cores.perigo,
  nao_coletado: cores.suave };

function SeloTag({ selo }: { selo: Selo }) {
  return (
    <Text style={{ alignSelf: 'flex-start', fontSize: 13, fontWeight: '700', color: '#FFFFFF', backgroundColor: COR_SELO[selo],
      paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' }}>{SELO_TEXTO[selo]}</Text>
  );
}

function Titulo({ children }: { children: React.ReactNode }) {
  return <Text style={{ fontSize: 18, fontWeight: '700', color: cores.texto, marginTop: 4 }}>{children}</Text>;
}

function ResumoTela({ resumo: r, idade, sexo, data, onOutro, onVoltar, onSobre }: {
  resumo: Resumo; idade: number; sexo: 0 | 1; data: string; onOutro: () => void; onVoltar: () => void; onSobre: () => void;
}) {
  const [prev, setPrev] = useState(PREVALENCIA_PADRAO);
  const risco = r.p !== null && r.piTrain !== null ? riscoNatural(r.p, r.piTrain, prev) : null;
  return (
    <Tela titulo="Resumo da visita" rodape={<>
      <Botao texto="Ler outro QR" onPress={onOutro} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Botao texto="Sobre os modelos" tipo="secundario" onPress={onSobre} /></View>
        <View style={{ flex: 1 }}><Botao texto="Início" tipo="secundario" onPress={onVoltar} /></View>
      </View></>}>
      <Texto suave>Visita de {data.split('-').reverse().join('/')} · {idade} anos · {sexo === 1 ? 'masculino' : 'feminino'}</Texto>

      {r.alertas.map((a) => <Caixa key={a} tom="aviso"><Texto>⚠ {a}</Texto></Caixa>)}

      <Caixa>
        <Texto suave>Recomendação (só pela cascata olfatória)</Texto>
        <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: '800',
          color: r.recomendacao === 'encaminhar' ? cores.primaria : r.recomendacao ? cores.ok : cores.perigo }}>
          {r.recomendacao ? RECOMENDACAO_TEXTO[r.recomendacao] : 'Sem recomendação'}
        </Text>
        {r.motivo !== '' && <Texto suave>{r.motivo}</Texto>}
        <Texto suave>A Fase 1 (espiral, voz) não dispensa ninguém do teste de cheiro (E8).</Texto>
      </Caixa>

      <Titulo>Módulos</Titulo>
      {r.modulos.map((m) => (
        <Caixa key={m.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 17, fontWeight: '600', color: cores.texto, flexShrink: 1 }}>{m.nome}</Text>
            <SeloTag selo={m.selo} />
          </View>
          <Texto suave>{m.detalhe}</Texto>
          {m.id === 'espiral' && r.espiral && <>
            {r.espiral.pD !== null && (
              <Texto>Escore exploratório (mão direita): em 1000 pessoas como esta, cerca de{' '}
                {riscoNatural(r.espiral.pD, r.espiral.piTrain, prev).count} teriam Parkinson (prevalência {Math.round(prev * 100)}%).</Texto>
            )}
            {r.espiral.avisos.map((a) => <Texto key={a} suave>⚠ {a}</Texto>)}
          </>}
        </Caixa>
      ))}

      <Titulo>Risco estimado</Titulo>
      {risco ? (
        <Caixa>
          <Texto suave>Prevalência suposta de Parkinson entre pessoas triadas (≥ 60 anos, com queixa):</Texto>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {PREVALENCIAS.map((x) => (
              <Pressable key={x} accessibilityRole="radio" accessibilityState={{ selected: x === prev }}
                accessibilityLabel={`prevalência ${Math.round(x * 100)}%`} onPress={() => setPrev(x)}
                style={{ paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', borderRadius: 22, borderWidth: 1.5,
                  borderColor: cores.primaria, backgroundColor: x === prev ? cores.primaria : cores.cartao }}>
                <Text style={{ fontSize: 16, fontWeight: '600', color: x === prev ? cores.primariaTexto : cores.primaria }}>
                  {Math.round(x * 100)}%</Text>
              </Pressable>
            ))}
          </View>
          <Text style={{ fontSize: 20, fontWeight: '700', color: cores.texto }} accessibilityLiveRegion="polite">
            Em {risco.outOf} pessoas como esta, cerca de {risco.count} teriam Parkinson.
          </Text>
          <Texto suave>Modelo {r.modelo === 'b4' ? 'B4 (UPSIT-40)' : 'B1 (livreto 1)'} + idade + sexo, com P(PD) ajustada da
            prevalência do treino ({Math.round(100 * (r.piTrain ?? 0))}%) para {Math.round(prev * 100)}%. Estimativa de
            pesquisa, não é diagnóstico.</Texto>
        </Caixa>
      ) : <Caixa><Texto suave>Sem teste de cheiro: o risco não pode ser estimado.</Texto></Caixa>}

      <Titulo>Visita</Titulo>
      <Caixa>
        <Texto>Livretos usados: {r.livretos}{r.upsit40 !== null ? ` (UPSIT-40 = ${r.upsit40})` : ''}</Texto>
        <Texto>Tempo total: {formatarTempo(r.tempoTotalSeg)}</Texto>
        {r.tempos.map((t) => <Texto key={t.tarefa} suave>{TAREFA_TEXTO[t.tarefa] ?? t.tarefa}: {formatarTempo(t.seg)}</Texto>)}
      </Caixa>
      <Caixa>
        <Texto>Queixas</Texto>
        {r.queixas.map((q) => <Texto key={q} suave>• {q}</Texto>)}
        {r.exclusoes.length > 0 && <><Texto>Exclusões do teste de cheiro</Texto>
          {r.exclusoes.map((x) => <Texto key={x} suave>• {x}</Texto>)}</>}
      </Caixa>
    </Tela>
  );
}
