/** Start screen: choose the agent mode (PIN, visits) or the doctor mode (read a QR); "Sobre os modelos". */
import { SUBTITULO_INICIO } from '../protocol';
import { Botao, Caixa, Tela, Texto } from '../ui';

export function InicioScreen({ onAgente, onMedico, onSobre }: {
  onAgente: () => void; onMedico: () => void; onSobre: () => void;
}) {
  return (
    <Tela titulo="MosaicoDP" rodape={<Botao texto="Sobre os modelos" tipo="secundario" onPress={onSobre} />}>
      <Texto suave>{SUBTITULO_INICIO}</Texto>
      <Caixa>
        <Texto>Agente comunitário de saúde: visitas, teste de cheiro e QR para o médico.</Texto>
        <Botao texto="Modo agente" onPress={onAgente} />
      </Caixa>
      <Caixa>
        <Texto>Médico: ler o QR trazido da visita e ver o resumo.</Texto>
        <Botao texto="Modo médico (ler QR)" onPress={onMedico} />
      </Caixa>
      <Texto suave>Nenhum dado sai deste celular. O modo médico não guarda nada.</Texto>
    </Tela>
  );
}
