// Aviso de descida do Modo Viagem: a pessoa escolhe o ponto onde vai
// descer e o app avisa ao se aproximar, usando o GPS do próprio aparelho.
//
// Limites honestos (também escritos na interface): no navegador/PWA o GPS
// só funciona com o app aberto e a tela ligada. Aqui ficam só as regras
// puras de distância — quem toca som/vibração é o componente.

/** Distância (m) em que o aviso "prepare-se para descer" dispara. */
export const DISTANCIA_AVISO_M = 400;
/** Distância (m) em que o aviso "é o seu ponto" dispara. */
export const DISTANCIA_CHEGADA_M = 90;
/** Acima desta imprecisão do GPS (m), a leitura não dispara aviso. */
export const PRECISAO_MAXIMA_M = 250;
/** Leituras seguidas dentro do raio para confirmar (anti falso positivo). */
export const LEITURAS_PARA_CONFIRMAR = 2;

export interface Coordenada {
  lat: number;
  lng: number;
}

/** Distância em metros entre duas coordenadas (haversine). */
export function distanciaM(a: Coordenada, b: Coordenada): number {
  const R = 6371000;
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLng = (b.lng - a.lng) * Math.PI / 180;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export type EstadoDescida = 'longe' | 'perto' | 'chegou';

export interface AvaliacaoDescida {
  estado: EstadoDescida;
  /** Distância até o ponto de descida, em metros. */
  distancia: number;
  /** true quando a leitura do GPS é imprecisa demais para avisar. */
  gpsFraco: boolean;
}

/**
 * Avalia uma leitura de GPS contra o ponto de descida.
 * GPS fraco nunca vira "perto"/"chegou": melhor atrasar o aviso do que
 * mandar a pessoa descer no ponto errado.
 */
export function avaliarDescida(
  posicao: Coordenada & { accuracy?: number },
  ponto: Coordenada,
): AvaliacaoDescida {
  const distancia = distanciaM(posicao, ponto);
  const gpsFraco = (posicao.accuracy ?? 0) > PRECISAO_MAXIMA_M;
  if (gpsFraco) return { estado: 'longe', distancia, gpsFraco };
  if (distancia <= DISTANCIA_CHEGADA_M) return { estado: 'chegou', distancia, gpsFraco };
  if (distancia <= DISTANCIA_AVISO_M) return { estado: 'perto', distancia, gpsFraco };
  return { estado: 'longe', distancia, gpsFraco };
}
