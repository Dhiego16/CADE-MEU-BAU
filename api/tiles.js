// Proxy de tiles do mapa: busca o tile padrão do OpenStreetMap e entrega
// pela própria origem (utils/mapTiles.ts aponta para cá).
//
// Por quê: tile de terceiro direto no navegador não desenhava em
// cademeubau.com.br (fundo cinza, só marcadores). Pela própria origem
// funciona igual nos dois domínios e no APK, e o cache longo na borda
// faz o CDN absorver quase tudo — o OSM só é consultado quando um tile
// novo aparece ou o cache vence (tiles de rua mudam raramente).
//
// Política de uso do servidor público do OSM: User-Agent identificado
// com contato, Referer do domínio e cache de pelo menos 7 dias. É um
// servidor mantido por doação, de uso leve: se ele bloquear ou falhar,
// o proxy cai automaticamente para o Esri World Street Map (fonte
// anterior) com cache curto, para o usuário nunca ver mapa cinza e o
// OSM voltar a ser tentado depois. Crédito © OpenStreetMap continua na
// tela (atribuição do Leaflet).

const OSM_TILE = 'https://tile.openstreetmap.org';
const ESRI_TILE =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile';
const USER_AGENT = 'CadeMeuBau/1.0 (+https://cademeubau.com.br)';
const REFERER = 'https://cademeubau.com.br/';

// Inteiro decimal sem sinal nem fração; qualquer outra coisa é inválido.
function inteiro(valor) {
  if (typeof valor !== 'string' || !/^\d+$/.test(valor)) return null;
  return Number(valor);
}

// z 0–19 (maxZoom do mapa); x/y dentro da grade do zoom (0 até 2^z - 1).
export function tileValido(z, x, y) {
  if (z === null || x === null || y === null) return false;
  if (z > 19) return false;
  const limite = 2 ** z;
  return x < limite && y < limite;
}

// Busca um tile e devolve { imagem, contentType } ou null em qualquer
// falha (rede, status de erro ou resposta que não é imagem — ex.:
// página de bloqueio do servidor de tiles).
async function buscarTile(url, signal, contentTypePadrao) {
  try {
    const upstream = await fetch(url, {
      signal,
      headers: { 'User-Agent': USER_AGENT, Referer: REFERER },
    });
    if (!upstream.ok) return null;
    const contentType = upstream.headers.get('content-type') || contentTypePadrao;
    if (!contentType.startsWith('image/')) return null;
    const imagem = Buffer.from(await upstream.arrayBuffer());
    if (imagem.length === 0) return null;
    return { imagem, contentType };
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ erro: 'Método não permitido.' });

  const z = inteiro(req.query.z);
  const x = inteiro(req.query.x);
  const y = inteiro(req.query.y);

  if (!tileValido(z, x, y)) {
    return res.status(400).json({ erro: 'Parâmetros obrigatórios: z (0–19), x e y dentro do zoom.' });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    // O OSM ordena o caminho como {z}/{x}/{y}.png.
    const osm = await buscarTile(`${OSM_TILE}/${z}/${x}/${y}.png`, controller.signal, 'image/png');
    if (osm) {
      res.setHeader('Content-Type', osm.contentType);
      res.setHeader(
        'Cache-Control',
        'public, max-age=604800, s-maxage=604800, stale-while-revalidate=2592000'
      );
      return res.status(200).send(osm.imagem);
    }

    // Fallback: Esri ordena o caminho como tile/{z}/{y}/{x}. Cache curto
    // para o OSM voltar a ser tentado em breve, sem prender o visual
    // antigo na borda por uma semana.
    console.error('Tile do OSM indisponível; usando fallback Esri:', z, x, y);
    const esri = await buscarTile(`${ESRI_TILE}/${z}/${y}/${x}`, controller.signal, 'image/jpeg');
    if (esri) {
      res.setHeader('Content-Type', esri.contentType);
      res.setHeader(
        'Cache-Control',
        'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400'
      );
      return res.status(200).send(esri.imagem);
    }

    return res.status(502).json({ erro: 'Serviço de mapa indisponível no momento.' });
  } finally {
    clearTimeout(timeout);
  }
}
