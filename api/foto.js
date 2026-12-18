// Proxy da foto da conta Google: busca a imagem no googleusercontent.com
// e entrega pela própria origem (utils/avatar.ts aponta para cá).
//
// Por quê: a foto do perfil aparecia quebrada em cademeubau.com.br mesmo
// com CSP liberando *.googleusercontent.com e referrerPolicy no-referrer
// (mesmo padrão dos tiles do mapa — ver api/tiles.js). Pela própria origem
// funciona igual nos dois domínios e no APK.
//
// Segurança: só aceita https em *.googleusercontent.com, sem credenciais
// nem porta customizada — nada de proxy aberto (SSRF).

const USER_AGENT = 'CadeMeuBau/1.0 (+https://cademeubau.com.br)';

export function fotoValida(valor) {
  if (typeof valor !== 'string' || !valor) return null;
  let u;
  try { u = new URL(valor); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== '443') return null;
  if (!u.hostname.endsWith('.googleusercontent.com')) return null;
  return u.toString();
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ erro: 'Método não permitido.' });

  const url = fotoValida(req.query.u);
  if (!url) return res.status(400).json({ erro: 'Foto inválida.' });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const fotoRes = await fetch(url, {
      signal: controller.signal,
      redirect: 'error', // nunca seguir redirect para fora do googleusercontent
      headers: { 'User-Agent': USER_AGENT },
    });
    clearTimeout(timeout);

    const tipo = fotoRes.headers.get('content-type') || '';
    if (!fotoRes.ok || !tipo.startsWith('image/')) {
      return res.status(502).json({ erro: 'Foto indisponível no momento.' });
    }

    // Teto de tamanho: foto de perfil é pequena; resposta gigante é abuso/erro.
    const MAX_BYTES = 2 * 1024 * 1024;
    const declarado = Number(fotoRes.headers.get('content-length'));
    if (Number.isFinite(declarado) && declarado > MAX_BYTES) {
      return res.status(502).json({ erro: 'Foto indisponível no momento.' });
    }
    const imagem = Buffer.from(await fotoRes.arrayBuffer());
    if (imagem.length > MAX_BYTES) {
      return res.status(502).json({ erro: 'Foto indisponível no momento.' });
    }
    res.setHeader('Content-Type', tipo);
    res.setHeader(
      'Cache-Control',
      'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000'
    );
    return res.status(200).send(imagem);
  } catch (err) {
    clearTimeout(timeout);
    console.error('Erro ao buscar foto da conta:', err);
    return res.status(502).json({ erro: 'Foto indisponível no momento.' });
  }
}
