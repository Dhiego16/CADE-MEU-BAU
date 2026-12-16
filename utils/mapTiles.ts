// Tiles do mapa: Esri World Street Map (gratuito, sem chave, com crédito),
// servidos pela própria origem via /api/tiles (proxy em api/tiles.js).
//
// Histórico: tile.openstreetmap.org direto parou de entregar no domínio
// cademeubau.com.br (fundo cinza — política do servidor público do OSM);
// CARTO basemaps passou a exigir chave (placeholder "API KEY REQUIRED");
// e o Esri direto, embora entregue o tile com Referer dos dois domínios,
// também não desenhava em cademeubau.com.br no navegador — algo na
// entrega de tile de terceiro para a origem nova bloqueava antes da rede.
// Servindo pela própria origem, funciona igual nos dois domínios e no APK.
export const MAP_TILE_URL = '/api/tiles?z={z}&x={x}&y={y}';
export const MAP_TILE_ATTRIBUTION =
  'Tiles © Esri — Source: Esri, DeLorme, NAVTEQ, USGS, Intermap, iPC, NRCAN, Esri Japan, METI, Esri China (Hong Kong), Esri (Thailand), TomTom';
export const MAP_TILE_OPTIONS = { attribution: MAP_TILE_ATTRIBUTION, maxZoom: 19 };
