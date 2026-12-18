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
// tela (atribuição do Leaflet); quando o fallback Esri entra, o header
// X-Tile-Source marca a fonte (a atribuição na tela não troca sozinha).
//
// Proteção contra hotlink: Referer/Origin explícitos de fora dos
// domínios do app/Admin são recusados (403) e o CORS não é mais '*'
// (só ecoa origem permitida). Sem Referer/Origin (ex.: APK/WebView,
// iframe sandbox do espaço Admin reserva) a requisição passa —
// bloquear ausência quebraria esses clientes, e quem abusa com curl
// sempre pode forjar o Referer; o objetivo é não virar tile server
// gratuito para outros sites, não autenticação.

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

const HOSTS_PERMITIDOS = new Set([
  'cademeubau.com.br',
  'www.cademeubau.com.br',
  'admin.cademeubau.com.br',
  'cademeubau.vercel.app',
  'cade-meu-bau-admin.vercel.app',
  'localhost',
  '127.0.0.1',
  // Espaço Admin reserva (iframe sandbox no Muse): o mapinha dele
  // busca tiles daqui; sem isto o Referer muse.ai seria recusado.
  'muse.ai',
]);

function hostPermitido(hostname) {
  return HOSTS_PERMITIDOS.has(hostname) || hostname.endsWith('.muse.ai');
}

// Origem/Referer explícito e de fora = hotlink, recusa. Ausente ou
// "null" (sandbox/APK) passa. Exportada para teste.
export function origemTilePermitida(req) {
  for (const valor of [req.headers?.origin, req.headers?.referer]) {
    if (!valor || valor === 'null') continue;
    try {
      if (!hostPermitido(new URL(valor).hostname)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

// Busca um tile e devolve { imagem, contentType } ou null em qualquer
// falha (rede, status de erro ou resposta que não é imagem — ex.:
// página de bloqueio do servidor de tiles). Timeout próprio por
// tentativa: OSM lento não rouba o tempo do fallback Esri.
async function buscarTile(url, contentTypePadrao) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const upstream = await fetch(url, {
      signal: controller.signal,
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
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(req, res) {
  const origin = req.headers?.origin;
  if (origin && origin !== 'null' && origemTilePermitida(req)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin, Referer');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (!origemTilePermitida(req)) {
    return res.status(403).json({ erro: 'Tiles só para o Cadê Meu Baú.' });
  }

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ erro: 'Método não permitido.' });

  const z = inteiro(req.query.z);
  const x = inteiro(req.query.x);
  const y = inteiro(req.query.y);

  if (!tileValido(z, x, y)) {
    return res.status(400).json({ erro: 'Parâmetros obrigatórios: z (0–19), x e y dentro do zoom.' });
  }

  try {
    // O OSM ordena o caminho como {z}/{x}/{y}.png.
    const osm = await buscarTile(`${OSM_TILE}/${z}/${x}/${y}.png`, 'image/png');
    if (osm) {
      res.setHeader('Content-Type', osm.contentType);
      res.setHeader('X-Tile-Source', 'osm');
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
    const esri = await buscarTile(`${ESRI_TILE}/${z}/${y}/${x}`, 'image/jpeg');
    if (esri) {
      res.setHeader('Content-Type', esri.contentType);
      res.setHeader('X-Tile-Source', 'esri-fallback');
      res.setHeader(
        'Cache-Control',
        'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400'
      );
      return res.status(200).send(esri.imagem);
    }

    return res.status(502).json({ erro: 'Serviço de mapa indisponível no momento.' });
  } catch {
    return res.status(502).json({ erro: 'Serviço de mapa indisponível no momento.' });
  }
}
