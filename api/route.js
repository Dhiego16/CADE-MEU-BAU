// Rota a pé do usuário até o ponto (Modo Viagem), pelas ruas.
//
// Serviço: OSRM com perfil a pé mantido pela FOSSGIS em
// routing.openstreetmap.de/routed-foot — os mesmos servidores das direções
// do openstreetmap.org. Gratuito e sem chave (o OpenRouteService anterior
// exigia ORS_API_KEY; sem a env var configurada, a rota nunca aparecia).
//
// Política de uso da FOSSGIS: uso razoável, no máximo 1 requisição/segundo,
// User-Agent identificando o app e atribuição ao OpenStreetMap/OSRM (a tela
// mostra o crédito). Para respeitar isso: o cliente só recalcula quando o
// usuário anda >50 m, as coordenadas são arredondadas (~1 m) e a resposta
// é cacheada na borda por 10 min — a mesma rota não bate no serviço de novo.
//
// Resposta normalizada: { distanceM, coordinates: [[lng, lat], ...] }.
// Em falha, 502 — o cliente desenha a linha reta marcada como aproximada.

const OSRM_FOOT = 'https://routing.openstreetmap.de/routed-foot/route/v1/driving';
const USER_AGENT = 'CadeMeuBau/1.0 (+https://cademeubau.vercel.app)';

function coordenada(valor, limite) {
  const n = Number(valor);
  if (!Number.isFinite(n) || Math.abs(n) > limite) return null;
  // ~1 m de precisão: basta para caminhar e melhora o cache.
  return Math.round(n * 100000) / 100000;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ erro: 'Método não permitido.' });

  const startLng = coordenada(req.query.startLng, 180);
  const startLat = coordenada(req.query.startLat, 90);
  const endLng = coordenada(req.query.endLng, 180);
  const endLat = coordenada(req.query.endLat, 90);

  if (startLng === null || startLat === null || endLng === null || endLat === null) {
    return res.status(400).json({ erro: 'Parâmetros obrigatórios: startLng, startLat, endLng, endLat.' });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const url = `${OSRM_FOOT}/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson`;
    const osrmRes = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, Referer: 'https://cademeubau.vercel.app/' },
    });
    clearTimeout(timeout);

    if (!osrmRes.ok) {
      return res.status(502).json({ erro: 'Serviço de rota indisponível no momento.' });
    }

    const data = await osrmRes.json();
    const rota = data?.code === 'Ok' ? data.routes?.[0] : null;
    const coordinates = rota?.geometry?.coordinates;
    const distanceM = rota?.distance;

    if (!Array.isArray(coordinates) || coordinates.length < 2 || typeof distanceM !== 'number') {
      return res.status(502).json({ erro: 'Não foi possível traçar a rota a pé.' });
    }

    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
    return res.status(200).json({ distanceM, coordinates, fonte: 'OSRM/OpenStreetMap' });
  } catch (err) {
    clearTimeout(timeout);
    console.error('Erro ao buscar rota a pé:', err);
    return res.status(502).json({ erro: 'Serviço de rota indisponível no momento.' });
  }
}
