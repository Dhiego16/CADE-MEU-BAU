// Situação do veículo como a RMTC entrega no tempo real (campo Situacao):
// NoHorario, Atrasado, Adiantado. Rótulo e cor nossos, sem inventar estado:
// valor desconhecido não vira selo.
export interface SituacaoVeiculo {
  rotulo: string;
  cor: string;
}

const SITUACOES: Record<string, SituacaoVeiculo> = {
  NoHorario: { rotulo: 'No horário', cor: '#22c55e' },
  Atrasado: { rotulo: 'Atrasado', cor: '#ef4444' },
  Adiantado: { rotulo: 'Adiantado', cor: '#f97316' },
};

export function situacaoVeiculo(status?: string | null): SituacaoVeiculo | null {
  if (!status) return null;
  return SITUACOES[status] ?? null;
}

/** HTML do cartão do ônibus no popup do mapa (dados já escapados pelo chamador). */
export function cartaoOnibusHtml(d: {
  linha: string;
  destino: string;
  numero?: number | string | null;
  status?: string | null;
  acessivel?: boolean | null;
}): string {
  const sit = situacaoVeiculo(d.status);
  const linhas = [`<strong>Linha ${d.linha}</strong> · ${d.destino}`];
  if (d.numero) linhas.push(`Veículo ${d.numero}`);
  if (sit) linhas.push(`<span style="color:${sit.cor};font-weight:700">●</span> ${sit.rotulo}`);
  if (d.acessivel) linhas.push('Acessível');
  return linhas.join('<br/>');
}
