// ── Trajeto a pé do usuário até o ponto (Modo Viagem) ────────────────────────
// A rota real pelas ruas vem do OSRM a pé mantido pela FOSSGIS
// (routing.openstreetmap.de/routed-foot — os mesmos servidores das direções
// do openstreetmap.org), acessado pelo proxy /api/route.js, sem chave.
// Política de uso: uso razoável, no máximo 1 requisição/segundo, User-Agent
// identificando o app e atribuição ao OpenStreetMap/OSRM. Por isso a rota é
// buscada uma vez e só recalculada quando o usuário anda uma distância
// relevante (ver deveRecalcularRota), e a resposta é cacheada no proxy.
// Se o serviço falhar, o fallback é a linha reta marcada como aproximada —
// guia visual, nunca apresentada como trajeto real.
// Testado em tests/rotaAPe.test.mjs.

export interface RotaAPe {
  distanceM: number;
  walkingMinutes: number;
  /** Pares [lng, lat] (ordem GeoJSON), prontos para virar [lat, lng] no Leaflet. */
  coordinates: [number, number][];
  /** true quando é a linha reta de fallback (serviço fora do ar), não o caminho pelas ruas. */
  aproximada?: boolean;
}

export interface Posicao {
  lat: number;
  lng: number;
}

/** Velocidade a pé usada em todo o app: 80 m/min. */
export const METROS_POR_MINUTO_A_PE = 80;

/** Só recalcula a rota depois de andar pelo menos isto (metros). */
export const DISTANCIA_RECALCULO_M = 50;

export function distanciaM(a: Posicao, b: Posicao): number {
  const R = 6371000;
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLng = (b.lng - a.lng) * Math.PI / 180;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function minutosAPe(distanceM: number): number {
  return Math.max(1, Math.round(distanceM / METROS_POR_MINUTO_A_PE));
}

/**
 * true quando vale buscar a rota de novo: ainda não buscou, ou o usuário
 * andou pelo menos DISTANCIA_RECALCULO_M desde a última busca. Evita chamar
 * o serviço de roteamento a cada atualização do GPS.
 */
export function deveRecalcularRota(
  ultimaBusca: Posicao | null,
  atual: Posicao,
  limiarM: number = DISTANCIA_RECALCULO_M,
): boolean {
  if (!ultimaBusca) return true;
  return distanciaM(ultimaBusca, atual) >= limiarM;
}

/** URL do proxy do app que calcula a rota a pé (ver api/route.js). */
export function urlRotaAPe(de: Posicao, ate: Posicao): string {
  return `/api/route?startLng=${de.lng}&startLat=${de.lat}&endLng=${ate.lng}&endLat=${ate.lat}`;
}

function coordenadaValida(c: unknown): c is [number, number] {
  return Array.isArray(c) && c.length >= 2 &&
    typeof c[0] === 'number' && Number.isFinite(c[0]) && Math.abs(c[0]) <= 180 &&
    typeof c[1] === 'number' && Number.isFinite(c[1]) && Math.abs(c[1]) <= 90;
}

/**
 * Lê a resposta do /api/route ({ distanceM, coordinates }) e devolve a rota
 * pronta, ou null se a resposta não trouxer um caminho utilizável.
 */
export function parseRespostaRota(data: unknown): RotaAPe | null {
  if (!data || typeof data !== 'object') return null;
  const { distanceM, coordinates } = data as { distanceM?: unknown; coordinates?: unknown };
  if (typeof distanceM !== 'number' || !Number.isFinite(distanceM) || distanceM < 0) return null;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  if (!coordinates.every(coordenadaValida)) return null;
  return {
    distanceM,
    walkingMinutes: minutosAPe(distanceM),
    coordinates: coordinates.map((c) => [c[0], c[1]] as [number, number]),
    aproximada: false,
  };
}

/**
 * Fallback honesto quando o serviço de rota falha: linha reta do usuário até
 * o ponto, marcada como aproximada para a tela desenhar diferente (guia,
 * não trajeto pelas ruas) e rotular como "em linha reta".
 */
export function rotaRetaFallback(de: Posicao, ate: Posicao): RotaAPe {
  const distanceM = distanciaM(de, ate);
  return {
    distanceM,
    walkingMinutes: minutosAPe(distanceM),
    coordinates: [[de.lng, de.lat], [ate.lng, ate.lat]],
    aproximada: true,
  };
}
