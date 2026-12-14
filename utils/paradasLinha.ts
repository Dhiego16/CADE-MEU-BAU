// Paradas conhecidas de uma linha, para mostrar como marcadores no mapa.
//
// A fonte é o mesmo `grafo-linhas.json` do planejador: um levantamento real
// do /api/ponto ao vivo (RMTC). Ele NÃO é o itinerário oficial completo —
// só entram paradas onde a linha foi vista com ônibus a caminho no momento
// do levantamento, e a ORDEM das paradas ao longo do trajeto não é
// conhecida. Por isso o mapa mostra só marcadores, sem nenhum traçado
// ligando as paradas: desenhar uma rota seria inventar o caminho.

import { GRAFO, getPonto } from './planejador.ts';
import type { GrafoLinhas, PontoInfo } from './planejador.ts';

export interface OpcoesParadasLinha {
  grafo?: GrafoLinhas;
  /** Resolve o id do ponto para coordenadas/nome (padrão: base do app). */
  resolverPonto?: (id: string) => PontoInfo | undefined;
}

/**
 * Normaliza o número da linha para casar com as chaves do grafo:
 * espaços fora, maiúsculas e zeros à esquerda removidos de linhas só
 * numéricas ("009" e "9" são a mesma linha; "NS1" continua "NS1").
 */
export function normalizarNumeroLinha(linha: string): string {
  const raw = String(linha ?? '').trim().toUpperCase();
  if (/^\d+$/.test(raw)) return raw.replace(/^0+(?=\d)/, '');
  return raw;
}

/**
 * Paradas conhecidas da linha (com coordenadas), sem duplicatas.
 * Devolve [] quando a linha não está no levantamento ou nenhuma parada
 * dela tem coordenadas na base — o chamador decide o que mostrar.
 */
export function paradasDaLinha(linha: string, opcoes: OpcoesParadasLinha = {}): PontoInfo[] {
  const grafo = opcoes.grafo ?? GRAFO;
  const resolver = opcoes.resolverPonto ?? getPonto;
  const alvo = normalizarNumeroLinha(linha);
  if (!alvo) return [];

  const ids: string[] = [];
  for (const [numero, pontos] of Object.entries(grafo.porLinha)) {
    if (normalizarNumeroLinha(numero) === alvo) ids.push(...pontos);
  }

  const vistos = new Set<string>();
  const paradas: PontoInfo[] = [];
  for (const id of ids) {
    if (vistos.has(id)) continue;
    vistos.add(id);
    const ponto = resolver(id);
    if (ponto && Number.isFinite(ponto.lat) && Number.isFinite(ponto.lng)) {
      paradas.push(ponto);
    }
  }
  return paradas;
}

/** true quando há paradas conhecidas suficientes para valer o mapa. */
export function temParadasDaLinha(linha: string, opcoes: OpcoesParadasLinha = {}): boolean {
  return paradasDaLinha(linha, opcoes).length >= 2;
}

/**
 * Limites (canto sudoeste e nordeste) para enquadrar as paradas no mapa,
 * ou null quando não há parada alguma.
 */
export function limitesDasParadas(
  paradas: PontoInfo[],
): [[number, number], [number, number]] | null {
  if (paradas.length === 0) return null;
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const p of paradas) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLng = Math.min(minLng, p.lng);
    maxLng = Math.max(maxLng, p.lng);
  }
  return [[minLat, minLng], [maxLat, maxLng]];
}
