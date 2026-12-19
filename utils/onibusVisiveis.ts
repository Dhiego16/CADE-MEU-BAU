// Ônibus ao vivo no mapa de pontos: só os próximos da vista (~1 km do
// centro), para não travar o mapa renderizando a frota toda. O filtro é no
// cliente, sobre os dados já buscados; arrastar/zoom só refiltra.

export const RAIO_ONIBUS_VISIVEL_M = 1000;
export const LIMITE_ONIBUS_VISIVEL = 120;

export interface OnibusComPosicao {
  lat?: number;
  lng?: number;
}

export function distanciaMetros(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Ônibus dentro do raio do centro da vista, do mais perto para o mais longe,
 * com teto de marcadores. Sem posição válida, fica fora.
 */
export function onibusPertoDaVista<T extends OnibusComPosicao>(
  frota: T[],
  centro: { lat: number; lng: number },
  raioM: number = RAIO_ONIBUS_VISIVEL_M,
  limite: number = LIMITE_ONIBUS_VISIVEL,
): T[] {
  return frota
    .filter((b): b is T & { lat: number; lng: number } =>
      typeof b.lat === 'number' && typeof b.lng === 'number' && b.lat !== 0 && b.lng !== 0)
    .map(b => ({ b, d: distanciaMetros(centro.lat, centro.lng, b.lat, b.lng) }))
    .filter(({ d }) => d <= raioM)
    .sort((x, y) => x.d - y.d)
    .slice(0, limite)
    .map(({ b }) => b);
}
