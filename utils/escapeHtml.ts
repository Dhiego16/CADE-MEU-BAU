// Escape de HTML para textos que entram em HTML montado à mão
// (popups e divIcons do Leaflet). O React já escapa o que ele renderiza,
// mas o Leaflet injeta o conteúdo do popup como HTML — um nome de
// destino/parada vindo da RMTC (ou de ponto sugerido pela comunidade)
// com "<script>" ou "<img onerror>" executaria no navegador do usuário.
// Todo dado externo interpolado em bindPopup/divIcon passa por aqui.

const ENTIDADES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapa &, <, >, " e ' para uso seguro dentro de HTML/atributos. */
export function escapeHtml(valor: unknown): string {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => ENTIDADES[c]);
}
