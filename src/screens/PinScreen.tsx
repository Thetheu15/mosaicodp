/** PIN lock: created on first use (typed twice), stored in the OS keystore; 5 wrong tries -> 30 s wait. */
import { useEffect, useState } from 'react';
import { Text, TextInput } from 'react-native';
import { pinValido } from '../flow';
import { gravarPin, lerPin } from '../storage';
import { Botao, Caixa, cores, s, Tela, Texto } from '../ui';

export function PinScreen({ onOk, onVoltar }: { onOk: () => void; onVoltar: () => void }) {
  const [salvo, setSalvo] = useState<string | null | undefined>(undefined);
  const [pin, setPin] = useState('');
  const [primeiro, setPrimeiro] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [falhas, setFalhas] = useState(0);
  const [bloqueadoAte, setBloqueadoAte] = useState(0);

  useEffect(() => {
    lerPin().then(setSalvo).catch(() => setSalvo(null));
  }, []);

  if (salvo === undefined) return <Tela titulo="Triagem PD"><Texto suave>Carregando…</Texto></Tela>;

  const criando = salvo === null;
  const confirmar = async () => {
    setErro('');
    if (criando) {
      if (!pinValido(pin)) return setErro('O PIN deve ter de 4 a 8 números.');
      if (primeiro === null) {
        setPrimeiro(pin);
        setPin('');
        return;
      }
      if (pin !== primeiro) {
        setPrimeiro(null);
        setPin('');
        return setErro('Os PINs não conferem. Comece de novo.');
      }
      await gravarPin(pin);
      return onOk();
    }
    if (Date.now() < bloqueadoAte) return setErro('Muitas tentativas. Aguarde 30 segundos.');
    if (pin === salvo) return onOk();
    const f = falhas + 1;
    setFalhas(f);
    setPin('');
    if (f >= 5) {
      setFalhas(0);
      setBloqueadoAte(Date.now() + 30_000);
      return setErro('Muitas tentativas. Aguarde 30 segundos.');
    }
    setErro('PIN incorreto.');
  };

  return (
    <Tela titulo="Triagem PD — agente" rodape={<>
      <Botao texto={criando && primeiro === null ? 'Continuar' : 'Entrar'} onPress={confirmar} />
      <Botao texto="Voltar" tipo="secundario" onPress={onVoltar} /></>}>
      <Texto>
        {criando ? (primeiro === null ? 'Primeiro uso: crie um PIN de 4 a 8 números.' : 'Digite o PIN de novo para confirmar.')
          : 'Digite o PIN para abrir as visitas.'}
      </Texto>
      <TextInput style={s.input} value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 8))}
        keyboardType="number-pad" secureTextEntry autoFocus accessibilityLabel="PIN" onSubmitEditing={confirmar} />
      {erro !== '' && <Text style={{ color: cores.perigo, fontSize: 16 }}>{erro}</Text>}
      <Caixa><Texto suave>Os dados das visitas ficam só neste celular e são apagados depois de gerar o QR.</Texto></Caixa>
    </Tela>
  );
}
