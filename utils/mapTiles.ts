// Tiles do mapa: CARTO basemaps (gratuito, com crédito), dados do OpenStreetMap.
// Antes era tile.openstreetmap.org direto, que parou de entregar os tiles no
// domínio cademeubau.com.br (fundo cinza, só marcadores) — política de uso do
// servidor público do OSM. O CARTO funciona nos dois domínios do app.
export const MAP_TILE_URL = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
export const MAP_TILE_ATTRIBUTION = '© OpenStreetMap © CARTO';
export const MAP_TILE_OPTIONS = { attribution: MAP_TILE_ATTRIBUTION, maxZoom: 19, subdomains: 'abcd' };
