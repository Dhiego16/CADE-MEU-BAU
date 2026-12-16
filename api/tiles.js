// Proxy de tiles do mapa: busca o tile no Esri World Street Map e entrega
// pela própria origem (utils/mapTiles.ts aponta para cá).
//
// Por quê: tile de terceiro direto no navegador não desenhava em
// cademeubau.com.br (fundo cinza, só marcadores), embora o mesmo tile
// abrisse direto e o curl com Referer dos dois domínios entregasse a
// imagem. Pela própria origem funciona igual nos dois domínios e no APK,
// e o cache longo na borda faz o CDN absorver quase tudo — a Esri só é
// consultada quando um tile novo aparece ou o cache vence (tiles de rua
// mudam raramente). Crédito Esri continua na tela (atribuição do Leaflet).

const ESRI_TILE =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile';
const USER_AGENT = 'CadeMeuBau/1.0 (+https://cademeubau.com.br)';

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
    // A Esri ordena o caminho como tile/{z}/{y}/{x}.
    const esriRes = await fetch(`${ESRI_TILE}/${z}/${y}/${x}`, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT },
    });
    clearTimeout(timeout);

    if (!esriRes.ok) {
      return res.status(502).json({ erro: 'Serviço de mapa indisponível no momento.' });
    }

    const imagem = Buffer.from(await esriRes.arrayBuffer());
    res.setHeader('Content-Type', esriRes.headers.get('content-type') || 'image/jpeg');
    res.setHeader(
      'Cache-Control',
      'public, max-age=604800, s-maxage=604800, stale-while-revalidate=2592000'
    );
    return res.status(200).send(imagem);
  } catch (err) {
    clearTimeout(timeout);
    console.error('Erro ao buscar tile do mapa:', err);
    return res.status(502).json({ erro: 'Serviço de mapa indisponível no momento.' });
  }
}
