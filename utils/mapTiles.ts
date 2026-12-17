// Tiles do mapa: OpenStreetMap padrão (visual detalhado, sem chave),
// servidos pela própria origem via /api/tiles (proxy em api/tiles.js).
//
// Histórico: tile.openstreetmap.org direto no navegador não desenhava em
// cademeubau.com.br (fundo cinza); CARTO basemaps passou a exigir chave
// (placeholder "API KEY REQUIRED"); Esri World Street Map via proxy
// funcionou, mas o visual bege/apagado foi considerado feio. Agora o
// proxy busca o tile padrão do OSM no servidor (User-Agent identificado,
// Referer do domínio, cache longo na borda — política de uso do OSM) e,
// se o OSM bloquear/falhar, cai para o Esri no servidor, sem o usuário
// ver mapa cinza. Servindo pela própria origem, funciona igual nos dois
// domínios e no APK.
export const MAP_TILE_URL = '/api/tiles?z={z}&x={x}&y={y}';
export const MAP_TILE_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
export const MAP_TILE_OPTIONS = { attribution: MAP_TILE_ATTRIBUTION, maxZoom: 19 };
