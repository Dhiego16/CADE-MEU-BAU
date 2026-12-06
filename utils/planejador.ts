// Planejador de rota: origem -> destino de ônibus, com até 1 baldeação.
//
// Os dados de quais linhas passam em quais pontos vêm de `grafo-linhas.json`,
// um levantamento real do /api/ponto ao vivo (ver scripts/gerar-grafo-linhas.mjs).
// A RMTC só lista linhas com ônibus a caminho no momento do levantamento, então
// o grafo NÃO é a grade oficial completa: linhas fora de horário podem faltar.
// O app é honesto sobre isso na tela da rota.
//
// Premissas documentadas (não são dados da RMTC):
// - a pé: 80 m/min (mesmo valor usado no resto do app);
// - dentro do ônibus: 300 m/min (~18 km/h) sobre a distância em linha reta
//   multiplicada por 1,4 (fator de desvio da rota real em relação à reta);
// - baldeação: +5 min de troca.
// Os tempos são estimativas. A próxima saída real vem da previsão ao vivo
// (/api/ponto) no hook que usa este módulo, nunca daqui.

import GRAFO_JSON from '../grafo-linhas.json' with { type: 'json' };
import PONTOS_JSON from '../pontos.json' with { type: 'json' };

export interface PontoInfo {
  id: string;
  lat: number;
  lng: number;
  nome: string;
}

export interface LinhaNoPonto {
  linha: string;
  destino: string;
}

export interface GrafoLinhas {
  geradoEm: string;
  totalPontos: number;
  pontosComLinhas: number;
  totalLinhas: number;
  porPonto: Record<string, LinhaNoPonto[]>;
  porLinha: Record<string, string[]>;
}

export interface OpcaoRota {
  tipo: 'direta' | 'baldeacao';
  linhas: string[];
  embarque: PontoInfo;
  baldeacao: PontoInfo | null;
  desembarque: PontoInfo;
  caminhadaMin: number;
  trajetoMin: number;
  trocaMin: number;
  totalMin: number;
}

export const GRAFO: GrafoLinhas = GRAFO_JSON as GrafoLinhas;

export const GRAFO_INFO = {
  geradoEm: GRAFO.geradoEm,
  totalPontos: GRAFO.totalPontos,
  pontosComLinhas: GRAFO.pontosComLinhas,
  totalLinhas: GRAFO.totalLinhas,
};

const PONTOS_MAP: Map<string, PontoInfo> = new Map(
  (PONTOS_JSON as PontoInfo[]).map((p) => [p.id, p]),
);

export function getPonto(id: string): PontoInfo | undefined {
  return PONTOS_MAP.get(id);
}

export function pontoMaisProximo(
  lat: number,
  lng: number,
  maxDistM = 2000,
  pontos: Map<string, PontoInfo> = PONTOS_MAP,
): PontoInfo | null {
  let melhor: PontoInfo | null = null;
  let melhorDist = Infinity;
  for (const ponto of pontos.values()) {
    const d = distanciaMetros(lat, lng, ponto.lat, ponto.lng);
    if (d < melhorDist) {
      melhorDist = d;
      melhor = ponto;
    }
  }
  return melhorDist <= maxDistM ? melhor : null;
}

/** Distância em metros (haversine). */
export function distanciaMetros(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Minutos a pé, a 80 m/min (mínimo 1). */
export function estimarCaminhadaMin(distM: number): number {
  return Math.max(1, Math.round(distM / 80));
}

/** Minutos dentro do ônibus (estimativa, ver premissas no topo do arquivo). */
export function estimarTrajetoMin(distM: number): number {
  return Math.max(1, Math.round((distM * 1.4) / 300));
}

/**
 * Converte a previsão da RMTC ("52", "2Aprox.", "Agora", "---") em minutos.
 * Devolve null quando não há previsão.
 */
export function parseMinutos(texto?: string | null): number | null {
  if (!texto) return null;
  const t = texto.trim().toLowerCase();
  if (t === '' || t === '---' || t === 'sem previsão') return null;
  if (t.includes('agora')) return 0;
  const n = parseInt(t.replace(/\D/g, ''), 10);
  return Number.isNaN(n) ? null : n;
}

/** Linhas de 1 dígito rodam como NSn no app (mesma regra da busca). */
export function formatarLinha(linha: string): string {
  const raw = String(linha).trim();
  return raw.length === 1 ? `NS${raw}` : raw;
}

export interface PontoTrajeto {
  papel: 'voce' | 'embarque' | 'baldeacao' | 'desembarque';
  /** null para "você" (posição do usuário, sem código de ponto). */
  id: string | null;
  lat: number;
  lng: number;
  nome: string;
}

export interface PernaTrajeto {
  tipo: 'ape' | 'onibus';
  de: [number, number]; // [lat, lng]
  para: [number, number]; // [lat, lng]
}

/**
 * Pontos e pernas para desenhar a opção no mapa, na ordem do trajeto.
 * O traço do ônibus é reto entre os pontos: o app não tem a geometria
 * real das ruas por onde a linha passa (ver nota na tela do mapa).
 * O ponto "você" só entra quando há usuário e caminhada até o embarque.
 */
export function trajetoMapa(
  opcao: OpcaoRota,
  usuario?: { lat: number; lng: number } | null,
): { pontos: PontoTrajeto[]; pernas: PernaTrajeto[] } {
  const pontos: PontoTrajeto[] = [];
  const pernas: PernaTrajeto[] = [];

  if (usuario && opcao.caminhadaMin > 0) {
    pontos.push({ papel: 'voce', id: null, lat: usuario.lat, lng: usuario.lng, nome: 'Você está aqui' });
    pernas.push({
      tipo: 'ape',
      de: [usuario.lat, usuario.lng],
      para: [opcao.embarque.lat, opcao.embarque.lng],
    });
  }

  pontos.push({
    papel: 'embarque',
    id: opcao.embarque.id,
    lat: opcao.embarque.lat,
    lng: opcao.embarque.lng,
    nome: opcao.embarque.nome,
  });
  if (opcao.baldeacao) {
    pontos.push({
      papel: 'baldeacao',
      id: opcao.baldeacao.id,
      lat: opcao.baldeacao.lat,
      lng: opcao.baldeacao.lng,
      nome: opcao.baldeacao.nome,
    });
    pernas.push({
      tipo: 'onibus',
      de: [opcao.embarque.lat, opcao.embarque.lng],
      para: [opcao.baldeacao.lat, opcao.baldeacao.lng],
    });
    pernas.push({
      tipo: 'onibus',
      de: [opcao.baldeacao.lat, opcao.baldeacao.lng],
      para: [opcao.desembarque.lat, opcao.desembarque.lng],
    });
  } else {
    pernas.push({
      tipo: 'onibus',
      de: [opcao.embarque.lat, opcao.embarque.lng],
      para: [opcao.desembarque.lat, opcao.desembarque.lng],
    });
  }
  pontos.push({
    papel: 'desembarque',
    id: opcao.desembarque.id,
    lat: opcao.desembarque.lat,
    lng: opcao.desembarque.lng,
    nome: opcao.desembarque.nome,
  });

  return { pontos, pernas };
}

export function linhasNoPonto(pontoId: string, grafo: GrafoLinhas = GRAFO): LinhaNoPonto[] {
  return grafo.porPonto[pontoId] ?? [];
}

const TROCA_MIN = 5;
const MAX_OPCOES = 5;
/** No máximo 2 opções por ponto de baldeação (salvo se não houver alternativa). */
const MAX_POR_PONTO_TROCA = 2;

export interface PlanejarOpcoes {
  grafo?: GrafoLinhas;
  pontos?: Map<string, PontoInfo>;
  /** Posição do usuário: usada só para estimar a caminhada até o embarque. */
  usuario?: { lat: number; lng: number } | null;
}

/**
 * Diversifica as opções: no máximo 2 por ponto de baldeação, para a lista não
 * ser 5 vezes o mesmo trajeto com outro par de linhas. Diretas não têm ponto
 * de troca e não entram no limite. Se as opções diversas não preencherem os
 * 5 lugares, completa com as demais (em ordem de tempo) — melhor mostrar uma
 * opção repetida do que uma lista curta. A lista final segue ordenada por
 * tempo total estimado.
 */
export function diversificarOpcoes(opcoes: OpcaoRota[], maxOpcoes: number = MAX_OPCOES): OpcaoRota[] {
  const ordenadas = [...opcoes].sort(
    (a, b) => a.totalMin - b.totalMin || (a.tipo === 'direta' ? -1 : 1),
  );
  const escolhidas: OpcaoRota[] = [];
  const porPontoTroca = new Map<string, number>();
  const puladas: OpcaoRota[] = [];
  for (const opcao of ordenadas) {
    const chaveTroca = opcao.baldeacao?.id ?? null;
    if (chaveTroca === null) {
      escolhidas.push(opcao);
      continue;
    }
    const usadas = porPontoTroca.get(chaveTroca) ?? 0;
    if (usadas < MAX_POR_PONTO_TROCA) {
      porPontoTroca.set(chaveTroca, usadas + 1);
      escolhidas.push(opcao);
    } else {
      puladas.push(opcao);
    }
  }
  for (const opcao of puladas) {
    if (escolhidas.length >= maxOpcoes) break;
    escolhidas.push(opcao);
  }
  return escolhidas
    .sort((a, b) => a.totalMin - b.totalMin || (a.tipo === 'direta' ? -1 : 1))
    .slice(0, maxOpcoes);
}

/**
 * Planeja origem -> destino com até 1 baldeação.
 * Devolve no máximo 5 opções ordenadas por tempo total estimado, com pontos
 * de baldeação diversificados (ver diversificarOpcoes).
 * Sem rota conhecida (fora da cobertura do levantamento): devolve [].
 */
export function planejarRota(
  origemId: string,
  destinoId: string,
  opcoes: PlanejarOpcoes = {},
): OpcaoRota[] {
  const grafo = opcoes.grafo ?? GRAFO;
  const pontos = opcoes.pontos ?? PONTOS_MAP;
  const origem = pontos.get(origemId);
  const destino = pontos.get(destinoId);
  if (!origem || !destino || origemId === destinoId) return [];

  const caminhadaMin = opcoes.usuario
    ? estimarCaminhadaMin(distanciaMetros(opcoes.usuario.lat, opcoes.usuario.lng, origem.lat, origem.lng))
    : 0;

  const linhasOrigem = [...new Set((grafo.porPonto[origemId] ?? []).map((l) => l.linha))];
  const linhasDestino = [...new Set((grafo.porPonto[destinoId] ?? []).map((l) => l.linha))];
  if (linhasOrigem.length === 0 || linhasDestino.length === 0) return [];

  const opcoesEncontradas: OpcaoRota[] = [];

  // Diretas: linhas que servem origem e destino.
  for (const linha of linhasOrigem) {
    if (!linhasDestino.includes(linha)) continue;
    const trajetoMin = estimarTrajetoMin(distanciaMetros(origem.lat, origem.lng, destino.lat, destino.lng));
    opcoesEncontradas.push({
      tipo: 'direta',
      linhas: [linha],
      embarque: origem,
      baldeacao: null,
      desembarque: destino,
      caminhadaMin,
      trajetoMin,
      trocaMin: 0,
      totalMin: caminhadaMin + trajetoMin,
    });
  }

  // Baldeações: linha A na origem, linha B no destino, ponto T em comum.
  const linhasDestinoSet = new Set(linhasDestino);
  for (const linhaA of linhasOrigem) {
    const pontosA = grafo.porLinha[linhaA] ?? [];
    for (const linhaB of linhasDestino) {
      if (linhaA === linhaB) continue;
      if (!linhasDestinoSet.has(linhaB)) continue;
      const pontosB = new Set(grafo.porLinha[linhaB] ?? []);
      let melhor: { ponto: PontoInfo; trajetoMin: number } | null = null;
      for (const pontoId of pontosA) {
        if (pontoId === origemId || pontoId === destinoId) continue;
        if (!pontosB.has(pontoId)) continue;
        const ponto = pontos.get(pontoId);
        if (!ponto) continue;
        const trajetoMin =
          estimarTrajetoMin(distanciaMetros(origem.lat, origem.lng, ponto.lat, ponto.lng)) +
          estimarTrajetoMin(distanciaMetros(ponto.lat, ponto.lng, destino.lat, destino.lng));
        if (!melhor || trajetoMin < melhor.trajetoMin) melhor = { ponto, trajetoMin };
      }
      if (!melhor) continue;
      opcoesEncontradas.push({
        tipo: 'baldeacao',
        linhas: [linhaA, linhaB],
        embarque: origem,
        baldeacao: melhor.ponto,
        desembarque: destino,
        caminhadaMin,
        trajetoMin: melhor.trajetoMin,
        trocaMin: TROCA_MIN,
        totalMin: caminhadaMin + melhor.trajetoMin + TROCA_MIN,
      });
    }
  }

  return diversificarOpcoes(opcoesEncontradas);
}
