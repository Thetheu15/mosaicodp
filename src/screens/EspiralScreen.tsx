/**
 * Phase 1 spiral (etapa 3/4), one attempt per hand: the person traces the grey Archimedean template (Zhu 2025 size,
 * portrait) with a finger. Records x, y (dp, relative to the canvas), t (ms) and the end of each stroke; features are
 * computed by the core after converting to Zhu px. The agent never sees a score (E8: Phase 1 dispenses nobody).
 */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Text, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Svg, { Circle, Polyline } from 'react-native-svg';
import {
  centroNaTela, dpParaZhuPx, escalaQueCabe, problemaNoDesenho, registroDe, spiralFeatures, templateZhuPx, ZHU_DPI, DP_PER_INCH,
  type EspiralRegistro, type Models, type SpiralPoint,
} from '../../core';
import { Botao, cores, Tela, Texto } from '../ui';

const MAO_TEXTO = { D: 'mão direita', E: 'mão esquerda' } as const;

export function EspiralScreen({ mao, modelos, onPronto, cronometro, pausa }: {
  mao: 'D' | 'E'; modelos: Models; onPronto: (r: EspiralRegistro | null) => void; cronometro?: number; pausa: ReactNode;
}) {
  const [tam, setTam] = useState<{ w: number; h: number } | null>(null);
  const tracos = useRef<SpiralPoint[][]>([]);
  const [, setTick] = useState(0);
  const [erro, setErro] = useState('');
  const t0 = useRef<number | null>(null);

  const escala = tam ? escalaQueCabe(tam.w, tam.h) : 1;
  const modelo = useMemo(() => {
    if (!tam) return '';
    const c = centroNaTela(tam.w, tam.h, escala);
    return templateZhuPx().map((p) => {
      const x = c.x + (p.x / ZHU_DPI.x) * DP_PER_INCH * escala;
      const y = c.y + (p.y / ZHU_DPI.y) * DP_PER_INCH * escala;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
  }, [tam, escala]);
  const inicio = modelo ? modelo.split(' ')[0].split(',').map(Number) : null;

  const agora = () => (globalThis.performance?.now?.() ?? Date.now());
  const ponto = (x: number, y: number) => {
    const t = agora();
    if (t0.current === null) t0.current = t;
    return { x, y, t: t - t0.current };
  };
  const pan = usePanGesture({
    minDistance: 0,
    disableReanimated: true,
    runOnJS: true,
    onBegin: (e) => {
      tracos.current.push([ponto(e.x, e.y)]);
      setErro('');
      setTick((n) => n + 1);
    },
    onUpdate: (e) => {
      const tr = tracos.current[tracos.current.length - 1];
      if (!tr) return;
      tr.push(ponto(e.x, e.y));
      if (tr.length % 3 === 0) setTick((n) => n + 1);
    },
    onFinalize: () => setTick((n) => n + 1),
  });

  const refazer = () => {
    tracos.current = [];
    t0.current = null;
    setErro('');
    setTick((n) => n + 1);
  };

  const concluir = () => {
    const pts = tracos.current.flat();
    const p = problemaNoDesenho(pts);
    if (p) return setErro(p);
    try {
      const f = spiralFeatures(dpParaZhuPx(pts, escala), modelos.espiral_preproc);
      onPronto(registroDe(f, tracos.current.length, escala));
    } catch {
      setErro('Não foi possível analisar o desenho. Refaça.');
    }
  };

  const desenhou = tracos.current.some((t) => t.length > 0);
  return (
    <Tela titulo={`Espiral: ${MAO_TEXTO[mao]}`} cronometro={cronometro} semRolagem rodape={<>
      {erro !== '' && <Text style={{ color: cores.perigo, fontSize: 16 }}>{erro}</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Botao texto="Refazer" tipo="secundario" desativado={!desenhou} onPress={refazer} /></View>
        <View style={{ flex: 1 }}><Botao texto="Concluir" desativado={!desenhou} onPress={concluir} /></View>
      </View>
      <Botao texto="Não foi possível nesta mão" tipo="secundario" onPress={() => onPronto(null)} />
      {pausa}</>}>
      <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
        <Texto>Com o celular deitado na mesa, peça para cobrir a espiral cinza com o dedo da {MAO_TEXTO[mao]}, começando
          no ponto azul, de fora para dentro, sem tirar o dedo.</Texto>
      </View>
      <GestureDetector gesture={pan}>
        <View style={{ flex: 1, backgroundColor: '#FFFFFF' }} accessibilityLabel={`área de desenho da ${MAO_TEXTO[mao]}`}
          onLayout={(e: LayoutChangeEvent) => setTam({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
          {tam && (
            <Svg width={tam.w} height={tam.h} pointerEvents="none">
              <Polyline points={modelo} fill="none" stroke="#B8BEC6" strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
              {inicio && <Circle cx={inicio[0]} cy={inicio[1]} r={9} fill={cores.primaria} />}
              {tracos.current.map((tr, i) => (
                <Polyline key={i} points={tr.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} fill="none"
                  stroke={cores.texto} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
              ))}
            </Svg>
          )}
          {escala < 0.999 && (
            <Text style={{ position: 'absolute', bottom: 4, left: 8, fontSize: 12, color: cores.suave }}>
              tela estreita: espiral em {(escala * 100).toFixed(0)}% do tamanho do estudo
            </Text>
          )}
        </View>
      </GestureDetector>
    </Tela>
  );
}
