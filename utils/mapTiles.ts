// Tiles do mapa: Esri World Street Map (gratuito, sem chave, com crédito).
// Antes era tile.openstreetmap.org direto, que parou de entregar os tiles
// no domínio cademeubau.com.br (fundo cinza, só marcadores — política de
// uso do servidor público do OSM). A troca seguinte, CARTO basemaps,
// também falhou: a CARTO passou a exigir chave e devolve placeholder
// "API KEY REQUIRED" nos dois domínios do app. O Esri entrega tile de
// verdade nos dois domínios (conferido com Referer de cada um).
export const MAP_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
export const MAP_TILE_ATTRIBUTION =
  'Tiles © Esri — Source: Esri, DeLorme, NAVTEQ, USGS, Intermap, iPC, NRCAN, Esri Japan, METI, Esri China (Hong Kong), Esri (Thailand), TomTom';
export const MAP_TILE_OPTIONS = { attribution: MAP_TILE_ATTRIBUTION, maxZoom: 19 };
