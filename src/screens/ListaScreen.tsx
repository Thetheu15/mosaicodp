/** Local visit list (code only, never a name). */
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { codigoValido, DECISAO_TEXTO, type Visita } from '../flow';
import { listarVisitas } from '../storage';
import { Botao, Caixa, cores, s, Tela, Texto } from '../ui';

const ETAPA_TEXTO: Record<Visita['etapa'], string> = {
  elegibilidade: 'elegibilidade', consentimento: 'consentimento', dados: 'dados', espiral_d: 'espiral (mão direita)',
  espiral_e: 'espiral (mão esquerda)', voz: 'voz', exclusoes: 'exclusões',
  livreto1: 'livreto 1', livretos234: 'livretos 2–4', resultado: 'resultado', nao_elegivel: 'não elegível',
};

export function ListaScreen({ onAbrir, onNova, onSair }: {
  onAbrir: (v: Visita) => void; onNova: (codigo: string) => void; onSair: () => void;
}) {
  const [visitas, setVisitas] = useState<Visita[] | null>(null);
  const [codigo, setCodigo] = useState('');

  useEffect(() => {
    listarVisitas().then(setVisitas).catch(() => setVisitas([]));
  }, []);

  return (
    <Tela titulo="Visitas" rodape={<Botao texto="Bloquear" tipo="secundario" onPress={onSair} />}>
      <Caixa>
        <Texto>Nova visita: use um código curto (ex.: rua + número da casa). Não use nome.</Texto>
        <TextInput style={s.input} value={codigo} onChangeText={(t) => setCodigo(t.replace(/[^A-Za-z0-9-]/g, '').slice(0, 12))}
          placeholder="Código (2 a 12 letras/números)" autoCapitalize="characters" accessibilityLabel="código da visita" />
        <Botao texto="Começar visita" desativado={!codigoValido(codigo)} onPress={() => onNova(codigo.toUpperCase())} />
      </Caixa>
      <Text style={{ fontSize: 18, fontWeight: '700', color: cores.texto, marginTop: 8 }}>Em andamento</Text>
      {visitas === null && <Texto suave>Carregando…</Texto>}
      {visitas?.length === 0 && <Texto suave>Nenhuma visita guardada neste celular.</Texto>}
      {visitas?.map((v) => (
        <Pressable key={v.id} accessibilityRole="button" onPress={() => onAbrir(v)}
          style={{ backgroundColor: cores.cartao, borderRadius: 10, borderWidth: 1, borderColor: cores.borda, padding: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 18, fontWeight: '600', color: cores.texto }}>{v.codigo}</Text>
            <Text style={{ fontSize: 15, color: cores.suave }}>{new Date(v.criadoEm).toLocaleDateString('pt-BR')}</Text>
          </View>
          <Text style={{ fontSize: 15, color: cores.suave }}>
            {v.decisao ? DECISAO_TEXTO[v.decisao] : `parou em: ${ETAPA_TEXTO[v.etapa]}`}
          </Text>
        </Pressable>
      ))}
    </Tela>
  );
}
