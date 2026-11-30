/**
 * Doctor mode: read the agent's QR (expo-camera) -> summary per module with status badges -> individual risk omitted (model not calibrated
 * for the target population) -> recommendation from the olfactory cascade only -> visit time and booklets.
 * The QR content stays in memory only; nothing is stored.
 */
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import type { Models } from '../../core';
import { lerQr } from '../flow';
import { TEXTO_ESCORE_ESPIRAL, type EscoreExibido } from '../medico';
import {
  formatarTempo, RECOMENDACAO_TEXTO, resumir, SELO_TEXTO, TAREFA_TEXTO, type Resumo, type Selo,
} from '../medico';
import { avisosDaSaida } from '../protocol';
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

const num = (x: number, d: number) => x.toFixed(d).replace('.', ',');
const UNID: Record<string, (x: number) => string> = {
  duracao: (x) => `${num(x, 1)} s`, vel_media: (x) => `${num(x, 0)} px/s`, cv_vel: (x) => num(x, 2),
  rms_radial: (x) => `${num(x, 1)} px`, pot_tremor: (x) => `${num(100 * x, 1)}%`,
};

/** Exploratory spiral score (D22): "escore", never "probabilidade" or "risco"; bars are log-odds contributions. */
function EscoreEspiralBloco({ e }: { e: EscoreExibido }) {
  if (!e.calculado) {
    return <Texto>Escore exploratório da espiral: não calculado ({e.motivo}).</Texto>;
  }
  const maxAbs = Math.max(0.5, ...e.contribuicoes.map((c) => Math.abs(c.valor)));
  return (
    <View style={{ gap: 6 }} accessibilityLabel={e.interpretavel ? `escore exploratório da espiral ${Math.round(e.escore)} de 100` : 'escore não interpretável'}>
      {e.interpretavel ? (
        <Text style={{ fontSize: 18, fontWeight: '700', color: cores.texto }}>
          Escore exploratório da espiral: {Math.round(e.escore)}/100
        </Text>
      ) : (
        <Text style={{ fontSize: 17, fontWeight: '700', color: cores.aviso }}>
          Escore não interpretável: medida fora da faixa da base ({e.alertasForaFaixa.join(', ')})
        </Text>
      )}
      <Texto suave>Contribuição de cada medida (log-odds; à direita aumenta o escore):</Texto>
      {e.contribuicoes.map((c) => (
        <View key={c.rotulo} style={{ gap: 2 }}>
          <Text style={{ fontSize: 14, color: cores.texto }}>
            {c.rotulo}: {c.medidas.map((k, i) => UNID[k](c.medido[i])).join(' · ')} ({c.valor >= 0 ? '+' : '−'}{num(Math.abs(c.valor), 2)})
          </Text>
          <View style={{ flexDirection: 'row', height: 10 }} accessibilityElementsHidden>
            <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end' }}>
              {c.valor < 0 && <View style={{ width: `${(100 * Math.abs(c.valor)) / maxAbs}%`, backgroundColor: cores.suave, borderRadius: 3 }} />}
            </View>
            <View style={{ width: 1, backgroundColor: cores.borda }} />
            <View style={{ flex: 1 }}>
              {c.valor > 0 && <View style={{ width: `${(100 * c.valor) / maxAbs}%`, backgroundColor: cores.primaria, borderRadius: 3 }} />}
            </View>
          </View>
        </View>
      ))}
      <Texto suave>{TEXTO_ESCORE_ESPIRAL}</Texto>
    </View>
  );
}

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
        <Texto suave>Recomendação baseada apenas na cascata olfatória; voz, espiral e queixas são evidências complementares.</Texto>
      </Caixa>
      {avisosDaSaida(r.recomendacao).map((a) => <Caixa key={a} tom="aviso"><Texto>{a}</Texto></Caixa>)}

      <Titulo>Módulos</Titulo>
      {r.modulos.map((m) => (
        <Caixa key={m.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 17, fontWeight: '600', color: cores.texto, flexShrink: 1 }}>{m.nome}</Text>
            <SeloTag selo={m.selo} />
          </View>
          <Texto suave>{m.detalhe}</Texto>
          {m.id === 'espiral' && r.espiral && <>
            {r.espiral.avisos.map((a) => <Texto key={a} suave>⚠ {a}</Texto>)}
            {r.espiral.escore && <EscoreEspiralBloco e={r.espiral.escore} />}
          </>}
        </Caixa>
      ))}

      <Titulo>Risco estimado</Titulo>
      <Caixa>
        <Texto suave>Estimativa de risco individual omitida: o modelo não está calibrado para a população-alvo. Resultado de
          pesquisa, não é diagnóstico.</Texto>
        {r.p !== null && r.piTrain !== null && (
          <Texto suave>Modelo {r.modelo === 'b4' ? 'B4 (UPSIT-40)' : 'B1 (livreto 1)'} + idade + sexo; prevalência efetiva do
            modelo (classes ponderadas): {Math.round(100 * r.piTrain)}%.</Texto>
        )}
      </Caixa>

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
