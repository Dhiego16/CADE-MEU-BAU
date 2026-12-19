// Ponto selecionado no mapa de pontos: só ele fica visível e o mapa
// aproxima nele; ao fechar o painel, os outros pontos voltam.

export const ZOOM_PONTO_SELECIONADO = 17;

/** Aproxima até 17 ao selecionar, sem afastar quem já estava mais perto. */
export function zoomAoSelecionarPonto(zoomAtual: number | undefined): number {
  if (!zoomAtual || Number.isNaN(zoomAtual)) return ZOOM_PONTO_SELECIONADO;
  return Math.min(18, Math.max(ZOOM_PONTO_SELECIONADO, zoomAtual));
}

/**
 * Opacidade de um pin de ponto.
 * Com ponto selecionado, só ele aparece (mesmo com a camada Pontos desligada,
 * para o cartão aberto sempre ter o pin dele no mapa).
 * Sem seleção, vale a camada e o raio de exibição.
 */
export function opacidadePonto(
  pontoId: string,
  selecionadoId: string | null,
  camadaPontos: boolean,
  dentroDoRaio: boolean,
): number {
  if (selecionadoId) return pontoId === selecionadoId ? 1 : 0;
  return camadaPontos && dentroDoRaio ? 1 : 0;
}

/**
 * Deslocamento do centro para o pin não ficar atrás do painel de horários,
 * que cobre a parte de baixo da tela: o centro vai um pouco para o sul e o
 * pin aparece na parte de cima do mapa.
 */
export function centroParaPontoComPainel(
  lat: number,
  lng: number,
  zoom: number,
  alturaMapaPx: number,
): [number, number] {
  const altura = alturaMapaPx > 0 ? alturaMapaPx : 600;
  const grausLatPorPixel = 360 / (256 * 2 ** zoom);
  const deslocamento = altura * 0.22 * grausLatPorPixel;
  return [lat - deslocamento, lng];
}
