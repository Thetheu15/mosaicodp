/** Agent mode (etapa 4): PIN -> visit list -> visit flow. Simple state machine; no router needed for a linear flow. */
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { parseModels } from './core';
import modelsRaw from './assets/models.json';
import { novaVisita, type Visita } from './src/flow';
import { ListaScreen } from './src/screens/ListaScreen';
import { PinScreen } from './src/screens/PinScreen';
import { VisitaScreen } from './src/screens/VisitaScreen';
import { cores } from './src/ui';

const modelos = parseModels(modelsRaw);
const BLOQUEIO_MS = 2 * 60 * 1000;

type Rota = { nome: 'pin' } | { nome: 'lista' } | { nome: 'visita'; visita: Visita };

const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export default function App() {
  const [rota, setRota] = useState<Rota>({ nome: 'pin' });
  const fundoDesde = useRef<number | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') fundoDesde.current = Date.now();
      if (st === 'active' && fundoDesde.current !== null) {
        if (Date.now() - fundoDesde.current > BLOQUEIO_MS) setRota({ nome: 'pin' });
        fundoDesde.current = null;
      }
    });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaProvider>
    <SafeAreaView style={st.raiz}>
      <StatusBar style="dark" />
      {rota.nome === 'pin' && <PinScreen onOk={() => setRota({ nome: 'lista' })} />}
      {rota.nome === 'lista' && (
        <ListaScreen onSair={() => setRota({ nome: 'pin' })}
          onAbrir={(v) => setRota({ nome: 'visita', visita: v })}
          onNova={(c) => setRota({ nome: 'visita', visita: novaVisita(c, Date.now(), novoId()) })} />
      )}
      {rota.nome === 'visita' && (
        <VisitaScreen key={rota.visita.id} inicial={rota.visita} modelos={modelos} onFechar={() => setRota({ nome: 'lista' })} />
      )}
    </SafeAreaView>
    </SafeAreaProvider>
  );
}

const st = StyleSheet.create({ raiz: { flex: 1, backgroundColor: cores.fundo } });
