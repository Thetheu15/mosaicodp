/** Small UI kit: large touch targets, high contrast, fixed research-prototype notice on every screen. */
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AVISO } from './protocol';

export const cores = {
  fundo: '#F6F7F9',
  cartao: '#FFFFFF',
  texto: '#1B1F24',
  suave: '#5A6370',
  borda: '#D5DAE0',
  primaria: '#1F5FAD',
  primariaTexto: '#FFFFFF',
  perigo: '#B42318',
  aviso: '#8A5A00',
  avisoFundo: '#FFF4D6',
  ok: '#16794A',
};

export function Tela({ titulo, children, rodape, cronometro, semRolagem }: {
  titulo: string; children: ReactNode; rodape?: ReactNode; cronometro?: number; semRolagem?: boolean;
}) {
  return (
    <View style={s.tela}>
      <View style={s.cabecalho}>
        <Text style={s.titulo} accessibilityRole="header">{titulo}</Text>
        {cronometro !== undefined && <Cronometro inicio={cronometro} />}
      </View>
      {semRolagem ? <View style={{ flex: 1 }}>{children}</View>
        : <ScrollView contentContainerStyle={s.corpo} keyboardShouldPersistTaps="handled">{children}</ScrollView>}
      {rodape && <View style={s.rodape}>{rodape}</View>}
      <Text style={s.aviso}>{AVISO}</Text>
    </View>
  );
}

function Cronometro({ inicio }: { inicio: number }) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const seg = Math.max(0, Math.floor((agora - inicio) / 1000));
  return (
    <Text style={s.cronometro} accessibilityLabel={`tempo nesta tarefa ${seg} segundos`}>
      tempo {Math.floor(seg / 60)}:{String(seg % 60).padStart(2, '0')}
    </Text>
  );
}

export function Botao({ texto, onPress, tipo = 'primario', desativado }: {
  texto: string; onPress: () => void; tipo?: 'primario' | 'secundario' | 'perigo'; desativado?: boolean;
}) {
  const estilo = tipo === 'primario' ? s.btnPrim : tipo === 'perigo' ? s.btnPerigo : s.btnSec;
  const cor = tipo === 'secundario' ? cores.primaria : cores.primariaTexto;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!desativado }} disabled={desativado}
      onPress={onPress} style={({ pressed }) => [s.btn, estilo, desativado && s.btnOff, pressed && s.btnPress]}>
      <Text style={[s.btnTexto, { color: cor }]}>{texto}</Text>
    </Pressable>
  );
}

export function Opcao({ texto, marcado, onPress }: { texto: string; marcado: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: marcado }} onPress={onPress}
      style={[s.opcao, marcado && s.opcaoOn]}>
      <Text style={[s.caixa, marcado && s.caixaOn]}>{marcado ? '✓' : ''}</Text>
      <Text style={s.opcaoTexto}>{texto}</Text>
    </Pressable>
  );
}

/** 0-10 picker with an explicit confirmation step (works the same on Android and web). */
export function Placar({ valor, onChange }: { valor: number | null; onChange: (n: number) => void }) {
  return (
    <View style={s.placar}>
      {Array.from({ length: 11 }, (_, n) => (
        <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} acertos`}
          onPress={() => onChange(n)} style={[s.num, valor === n && s.numOn]}>
          <Text style={[s.numTexto, valor === n && { color: cores.primariaTexto }]}>{n}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Texto({ children, suave }: { children: ReactNode; suave?: boolean }) {
  return <Text style={[s.texto, suave && { color: cores.suave }]}>{children}</Text>;
}

export function Caixa({ children, tom = 'neutro' }: { children: ReactNode; tom?: 'neutro' | 'aviso' }) {
  return <View style={[s.caixaInfo, tom === 'aviso' && { backgroundColor: cores.avisoFundo }]}>{children}</View>;
}

export const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  cabecalho: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16,
    paddingTop: 16, paddingBottom: 8 },
  titulo: { fontSize: 22, fontWeight: '700', color: cores.texto, flexShrink: 1 },
  cronometro: { fontSize: 16, color: cores.suave, fontVariant: ['tabular-nums'], marginLeft: 8 },
  corpo: { padding: 16, gap: 12 },
  rodape: { padding: 16, gap: 10, borderTopWidth: 1, borderTopColor: cores.borda, backgroundColor: cores.cartao },
  aviso: { textAlign: 'center', fontSize: 12, color: cores.aviso, backgroundColor: cores.avisoFundo, paddingVertical: 6 },
  btn: { minHeight: 52, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnPrim: { backgroundColor: cores.primaria },
  btnSec: { backgroundColor: cores.cartao, borderWidth: 1.5, borderColor: cores.primaria },
  btnPerigo: { backgroundColor: cores.perigo },
  btnOff: { opacity: 0.4 },
  btnPress: { opacity: 0.8 },
  btnTexto: { fontSize: 18, fontWeight: '600' },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, padding: 12, borderRadius: 10,
    backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda },
  opcaoOn: { borderColor: cores.primaria, borderWidth: 2 },
  caixa: { width: 28, height: 28, borderRadius: 6, borderWidth: 2, borderColor: cores.borda, textAlign: 'center',
    fontSize: 18, lineHeight: 24, color: cores.primariaTexto, overflow: 'hidden' },
  caixaOn: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  opcaoTexto: { fontSize: 17, color: cores.texto, flexShrink: 1 },
  placar: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  num: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center',
    backgroundColor: cores.cartao, borderWidth: 1.5, borderColor: cores.borda },
  numOn: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  numTexto: { fontSize: 22, fontWeight: '600', color: cores.texto },
  texto: { fontSize: 17, lineHeight: 24, color: cores.texto },
  caixaInfo: { padding: 14, borderRadius: 10, backgroundColor: cores.cartao, borderWidth: 1, borderColor: cores.borda,
    gap: 6 },
  input: { minHeight: 52, borderRadius: 10, borderWidth: 1.5, borderColor: cores.borda, backgroundColor: cores.cartao,
    paddingHorizontal: 14, fontSize: 22, color: cores.texto },
});
