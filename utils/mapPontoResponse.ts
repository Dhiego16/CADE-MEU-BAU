import type { SearchError } from '../types';

/** Classificação da resposta de /api/ponto, sem efeitos colaterais. */
export interface PontoResponseOutcome {
  error?: SearchError;
  layoutUnknown?: boolean;
}

/**
 * Classifica a resposta de /api/ponto.
 *
 * A RMTC devolve a mesma tabela vazia para ponto inexistente e para ponto
 * válido sem ônibus no momento (ex.: de madrugada), então uma lista vazia
 * nunca significa "ponto não existe" — vira 'no_buses' (ou 'no_lines'
 * quando há filtro de linha). Quando a fonte muda o formato, o backend
 * sinaliza com aviso 'layout_desconhecido' e isso vira 'layout_unknown'.
 */
export function mapPontoResponse(
  data: { horarios?: unknown; aviso?: unknown } | null | undefined,
  lineFilter: string,
): PontoResponseOutcome {
  if (!data || !Array.isArray(data.horarios)) {
    return { error: 'layout_unknown', layoutUnknown: true };
  }
  if (data.horarios.length > 0) return {};
  if (data.aviso === 'layout_desconhecido') {
    return { error: 'layout_unknown', layoutUnknown: true };
  }
  if (lineFilter.trim()) return { error: 'no_lines' };
  return { error: 'no_buses' };
}
