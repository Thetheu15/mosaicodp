/**
 * Start -> agent mode (etapa 4: PIN -> visit list -> visit flow) or doctor mode (etapa 5: read QR -> summary);
 * "Sobre os modelos" from both. Simple state machine; no router needed for a linear flow.
 */
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { parseModels } from './core';
import modelsRaw from './assets/models.json';
import { novaVisita, type Visita } from './src/flow';
import { InicioScreen } from './src/screens/InicioScreen';
import { ListaScreen } from './src/screens/ListaScreen';
import { MedicoScreen } from './src/screens/MedicoScreen';
import { PinScreen } from './src/screens/PinScreen';
import { SobreScreen } from './src/screens/SobreScreen';
import { VisitaScreen } from './src/screens/VisitaScreen';
import { cores } from './src/ui';

const modelos = parseModels(modelsRaw);
const BLOQUEIO_MS = 2 * 60 * 1000;

type Rota =
  | { nome: 'inicio' } | { nome: 'pin' } | { nome: 'lista' } | { nome: 'visita'; visita: Visita }
  | { nome: 'medico' } | { nome: 'sobre'; volta: 'inicio' | 'medico' };

const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export default function App() {
  const [rota, setRota] = useState<Rota>({ nome: 'inicio' });
  const rotaAtual = useRef(rota);
  rotaAtual.current = rota;
  const fundoDesde = useRef<number | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') fundoDesde.current = Date.now();
      if (st === 'active' && fundoDesde.current !== null) {
        const agente = ['lista', 'visita'].includes(rotaAtual.current.nome);
        if (agente && Date.now() - fundoDesde.current > BLOQUEIO_MS) setRota({ nome: 'pin' });
        fundoDesde.current = null;
      }
    });
    return () => sub.remove();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
    <SafeAreaView style={st.raiz}>
      <StatusBar style="dark" />
      {rota.nome === 'inicio' && (
        <InicioScreen onAgente={() => setRota({ nome: 'pin' })} onMedico={() => setRota({ nome: 'medico' })}
          onSobre={() => setRota({ nome: 'sobre', volta: 'inicio' })} />
      )}
      {rota.nome === 'pin' && <PinScreen onOk={() => setRota({ nome: 'lista' })} onVoltar={() => setRota({ nome: 'inicio' })} />}
      {rota.nome === 'lista' && (
        <ListaScreen onSair={() => setRota({ nome: 'inicio' })}
          onAbrir={(v) => setRota({ nome: 'visita', visita: v })}
          onNova={(c) => setRota({ nome: 'visita', visita: novaVisita(c, Date.now(), novoId()) })} />
      )}
      {rota.nome === 'visita' && (
        <VisitaScreen key={rota.visita.id} inicial={rota.visita} modelos={modelos} onFechar={() => setRota({ nome: 'lista' })} />
      )}
      {rota.nome === 'medico' && (
        <MedicoScreen modelos={modelos} onVoltar={() => setRota({ nome: 'inicio' })}
          onSobre={() => setRota({ nome: 'sobre', volta: 'medico' })} />
      )}
      {rota.nome === 'sobre' && <SobreScreen modelos={modelos} onVoltar={() => setRota({ nome: rota.volta })} />}
    </SafeAreaView>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const st = StyleSheet.create({ raiz: { flex: 1, backgroundColor: cores.fundo } });
