// Botão de GPS dos mapas: voltar à localização atual.
// Zoom ao centralizar: aproxima até 16, sem afastar quem já estava mais perto.
export const ZOOM_GPS = 16;

export function zoomAoCentralizar(zoomAtual: number | undefined): number {
  if (!zoomAtual || Number.isNaN(zoomAtual)) return ZOOM_GPS;
  return Math.min(18, Math.max(ZOOM_GPS, zoomAtual));
}

export const MSG_GPS_NEGADO =
  'Localização negada. Permita a localização nas configurações para voltar à sua posição.';
