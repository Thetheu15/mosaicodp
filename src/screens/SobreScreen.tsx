/** "Sobre os modelos": provenance of app/assets/models.json (aggregate parameters only). */
import type { Models } from '../../core';
import { Botao, Caixa, Tela, Texto } from '../ui';

type Auc = { auc: number; ic95: [number, number]; auc_hc_vs_hy1?: number; ic95_hc_vs_hy1?: [number, number]; fonte: string };

const f3 = (x: number) => x.toFixed(3).replace('.', ',');
const ic = (x: [number, number]) => `${f3(x[0])}–${f3(x[1])}`;

export function SobreScreen({ modelos: m, onVoltar }: { modelos: Models; onVoltar: () => void }) {
  const pv = m.proveniencia as {
    commit?: string; tags?: Record<string, string>; divisoes?: Record<string, string>;
    auc_validada?: Record<string, Auc>; amostras?: Record<string, string>;
  };
  const nomes: Record<string, string> = { b1: 'B1: livreto 1 + idade + sexo', b4: 'B4: UPSIT-40 + idade + sexo',
    espiral: 'Espiral (5 variáveis)' };
  return (
    <Tela titulo="Sobre os modelos" rodape={<Botao texto="Voltar" onPress={onVoltar} />}>
      <Caixa tom="aviso">
        <Texto>Protótipo de pesquisa, não é dispositivo médico. O app traz só parâmetros agregados (coeficientes,
          médias e desvios, limiares e prevalência efetiva do modelo); nenhum dado individual do PPMI.</Texto>
      </Caixa>
      <Caixa>
        <Texto>Versão dos modelos: {pv.commit ?? '?'} (gerado em {String((m as unknown as { gerado_em?: string }).gerado_em ?? '?').slice(0, 10)})</Texto>
        {Object.entries(pv.tags ?? {}).map(([k, v]) => <Texto key={k} suave>Pré-registro {k === 'fase1' ? 'etapa de coleta' : k}: {v}</Texto>)}
      </Caixa>
      {Object.entries(pv.auc_validada ?? {}).map(([k, a]) => (
        <Caixa key={k}>
          <Texto>{nomes[k] ?? k}</Texto>
          <Texto suave>AUC validada (5×3, fora da amostra): {f3(a.auc)} (IC 95% {ic(a.ic95)})</Texto>
          {a.auc_hc_vs_hy1 !== undefined && a.ic95_hc_vs_hy1 &&
            <Texto suave>HC vs. H&Y 1: {f3(a.auc_hc_vs_hy1)} (IC 95% {ic(a.ic95_hc_vs_hy1)})</Texto>}
          {m.modelos[k as keyof Models['modelos']] &&
            <Texto suave>Prevalência efetiva do modelo (classes ponderadas): {(100 * m.modelos[k as keyof Models['modelos']].pi_train).toFixed(0)}%</Texto>}
        </Caixa>
      ))}
      <Caixa>
        <Texto>Cascata olfatória</Texto>
        <Texto suave>Livreto 1 → conjunto conformal Mondrian (α = {String(m.conformal.alpha).replace('.', ',')}): {'{PD}'} encaminha,
          {' {HC}'} reavalia em 12 meses, {'{PD, HC}'} pede os livretos 2–4 e decide pelo B4 ≥ {f3(m.modelos.b4.youden_threshold)}.</Texto>
        <Texto suave>Etapa de coleta (espiral, voz): {m.fase1.motivo.replace('a Fase 1', 'a etapa de coleta')}.</Texto>
      </Caixa>
      <Caixa>
        <Texto>Amostras</Texto>
        {Object.entries(pv.amostras ?? {}).map(([k, v]) => <Texto key={k} suave>{k}: {v}</Texto>)}
      </Caixa>
    </Tela>
  );
}
