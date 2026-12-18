// Worker SitPass — consulta de saldo do Cadê Meu Baú.
//
// Rota antiga (GET /?cpf=...&cartaoIndex=...): raspava o site antigo do
// SitPass (/servicosonline/consultasaldo). O site foi refeito e esse
// caminho saiu do ar em dez/2026 (404) — mantida só para rollback.
//
// Rota nova (POST /saldo-portal { cpf, senha }): faz login no Portal do
// Bilhete Único (bilheteunico.sitpass.com.br) com as credenciais que o
// próprio usuário cadastrou no portal e consulta o saldo na API oficial
// do portal:
//   POST /api/sitpass/auth                       -> { success, data: { token } }
//   GET  /api/sitpass/bilhete-unico/cartao/      -> lista de cartões
//   GET  /api/sitpass/bilhete-unico/cartao/saldo?cdId=&crdSnr=
// A senha NÃO é gravada nem registrada em log: chega por HTTPS, é usada
// no login e descartada. O token também não sai do Worker.

const PORTAL = 'https://bilheteunico.sitpass.com.br';
const API = `${PORTAL}/api/sitpass/bilhete-unico`;
const AUTH = `${PORTAL}/api/sitpass/auth`;

const HEADERS_PORTAL = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 11; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'pt-BR,pt;q=0.9',
  'Referer': `${PORTAL}/`,
  'Origin': PORTAL,
};

// Quem pode chamar este Worker pelo navegador: o app publicado, o app
// Android/iOS (Capacitor) e o ambiente local de desenvolvimento. Sem isso,
// qualquer site poderia usar o Worker para testar CPF e senha no portal.
const ORIGENS_PERMITIDAS = new Set([
  'https://cademeubau.com.br',
  'https://www.cademeubau.com.br',
  'https://cademeubau.vercel.app', // endereço antigo, mantido em paralelo
  'https://localhost', // Capacitor Android
  'capacitor://localhost', // Capacitor iOS
]);

export function origemPermitida(origin) {
  if (!origin) return false;
  if (ORIGENS_PERMITIDAS.has(origin)) return true;
  return /^http:\/\/localhost(:\d+)?$/.test(origin); // dev local
}

function corsHeaders(request) {
  const origin = request.headers.get('Origin');
  if (!origemPermitida(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}

// Limite de consultas por IP na rota do portal: sem isso, um script poderia
// usar o Worker para testar senhas em massa e o portal bloquearia o IP do
// Worker para todo mundo. Contagem aproximada no KV (janela de 10 minutos).
const LIMITE_CONSULTAS = 15;
const JANELA_SEGUNDOS = 600;

async function excedeuLimite(request, env) {
  const kv = env?.ALERTS_KV;
  if (!kv) return false;
  const ip = request.headers.get('CF-Connecting-IP') || 'sem-ip';
  const chave = `rl:saldo-portal:${ip}`;
  try {
    const atual = Number(await kv.get(chave)) || 0;
    if (atual >= LIMITE_CONSULTAS) return true;
    await kv.put(chave, String(atual + 1), { expirationTtl: JANELA_SEGUNDOS });
    return false;
  } catch {
    return false; // KV fora do ar não pode derrubar a consulta
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // CORS preflight (só origens do app)
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders(request) });
    }

    // ── Rota nova: saldo via Portal do Bilhete Único ─────────────────────
    if (url.pathname === '/saldo-portal' && request.method === 'POST') {
      if (await excedeuLimite(request, env)) {
        return json({ erro: 'Muitas consultas seguidas. Aguarde alguns minutos e tente de novo.' }, 429, request);
      }
      return saldoPortal(request);
    }

    const cpf = url.searchParams.get('cpf');
    const cartaoIndex = url.searchParams.get('cartaoIndex');

    if (!cpf) {
      return json({ erro: 'CPF não informado' }, 400);
    }

    const cpfLimpo = cpf.replace(/\D/g, '');

    if (cpfLimpo.length !== 11) {
      return json({ erro: 'CPF inválido. Digite 11 dígitos.' }, 400);
    }

    const headers = {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 11; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      'Referer': 'https://www.sitpass.com.br/',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'pt-BR,pt;q=0.9',
    };

    try {
      // ── Passo 1: busca a página de listagem de cartões ───────────────────
      const resCartao = await fetch(
        `https://www.sitpass.com.br/servicosonline/consultasaldo/cartoes?cpf=${cpfLimpo}`,
        { headers }
      );

      if (!resCartao.ok) {
        return json({ erro: `Sitpass retornou erro ${resCartao.status}. Tente novamente.` }, 503);
      }

      const htmlCartao = await resCartao.text();

      // Extrai todos os cartões (cada um é um <form action=".../saldo">)
      const cartoes = extractCartoes(htmlCartao);

      if (cartoes.length === 0) {
        return json({ erro: 'Nenhum cartão encontrado para este CPF.' }, 404);
      }

      // ── Sem cartaoIndex → retorna lista de cartões ───────────────────────
      if (cartaoIndex === null) {
        return json({
          cpf: cpfLimpo,
          total: cartoes.length,
          cartoes: cartoes.map((c, i) => ({
            index:           i,
            tipoParceria:    c.tipoParceria,
            cartaoDescricao: c.cartaoDescricao,
            cartaoNumero:    c.cartaoNumero,
          })),
        }, 200);
      }

      // ── Com cartaoIndex → busca saldo do cartão escolhido ────────────────
      const idx = parseInt(cartaoIndex);

      if (isNaN(idx) || idx < 0 || idx >= cartoes.length) {
        return json({
          erro: `cartaoIndex inválido. Este CPF possui ${cartoes.length} cartão(ões) (índices 0 a ${cartoes.length - 1}).`
        }, 400);
      }

      const cartao = cartoes[idx];

      const params = new URLSearchParams({
        cpf:             cpfLimpo,
        cpfMascara:      '',
        tipoParceria:    cartao.tipoParceria,
        cartaoId:        cartao.cartaoId,
        crdsnr:          cartao.crdsnr,
        cartaoDesignId:  cartao.cartaoDesignId,
        cartaoDescricao: cartao.cartaoDescricao,
        cartaoNumero:    cartao.cartaoNumero,
      });

      const resSaldo = await fetch(
        `https://www.sitpass.com.br/servicosonline/consultasaldo/cartoes/saldo?${params}`,
        { headers }
      );

      if (!resSaldo.ok) {
        return json({ erro: `Erro ao buscar saldo: ${resSaldo.status}` }, 503);
      }

      const htmlSaldo = await resSaldo.text();

      // Tenta formato monetário: R$ X,XX
      const matchReais = htmlSaldo.match(/R\$\s*([\d,.]+)/);

      // Tenta formato viagens: X/Y dentro de <span>
      const matchViagens = htmlSaldo.match(/<span>(\d+)\/(\d+)<\/span>/);

      if (matchReais) {
        return json({
          cpf:             cpfLimpo,
          tipoParceria:    cartao.tipoParceria,
          cartaoNumero:    cartao.cartaoNumero,
          cartaoDescricao: cartao.cartaoDescricao,
          tipo_saldo:      'monetario',
          saldo:           matchReais[1],
          saldo_formatado: `R$ ${matchReais[1]}`,
        }, 200);
      }

      if (matchViagens) {
        const usadas    = parseInt(matchViagens[1]);
        const total     = parseInt(matchViagens[2]);
        const restantes = total - usadas;
        return json({
          cpf:               cpfLimpo,
          tipoParceria:      cartao.tipoParceria,
          cartaoNumero:      cartao.cartaoNumero,
          cartaoDescricao:   cartao.cartaoDescricao,
          tipo_saldo:        'viagens',
          viagens_usadas:    usadas,
          viagens_total:     total,
          viagens_restantes: restantes,
          saldo_formatado:   `${restantes}/${total} viagens restantes`,
        }, 200);
      }

      return json({ erro: 'Saldo não encontrado na resposta.' }, 404);

    } catch (err) {
      return json({ erro: `Erro interno: ${err.message}` }, 500);
    }
  }
};

// ── Portal do Bilhete Único ──────────────────────────────────────────────────

/**
 * Login no portal + lista de cartões + saldo de cada cartão.
 * Recebe { cpf, senha } do app (credenciais que o usuário criou no
 * portal). Senha e token nunca são gravados nem devolvidos.
 */
async function saldoPortal(request) {
  let corpo;
  try {
    corpo = await request.json();
  } catch {
    return json({ erro: 'Pedido inválido.' }, 400, request);
  }

  const cpfLimpo = String(corpo?.cpf ?? '').replace(/\D/g, '');
  const senha = typeof corpo?.senha === 'string' ? corpo.senha : '';

  if (cpfLimpo.length !== 11) {
    return json({ erro: 'CPF inválido. Digite 11 dígitos.' }, 400, request);
  }
  if (!senha) {
    return json({ erro: 'Senha do portal não informada.' }, 400, request);
  }

  try {
    // 1) Login
    const resLogin = await fetch(AUTH, {
      method: 'POST',
      headers: { ...HEADERS_PORTAL, 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: cpfLimpo, senha, tipoParceriaId: 4 }),
    });
    const login = await resLogin.json().catch(() => null);

    if (!login?.success || !login?.data?.token) {
      const detalhe = Array.isArray(login?.errors) && login.errors.length
        ? String(login.errors[0]?.message ?? login.errors[0] ?? '')
        : '';
      return json({
        erro: detalhe || 'CPF ou senha não conferem com os dados cadastrados no portal.',
      }, 401, request);
    }

    const headersAuth = { ...HEADERS_PORTAL, Authorization: `Bearer ${login.data.token}` };

    // 2) Lista de cartões
    const resCartoes = await fetch(`${API}/cartao/`, { headers: headersAuth });
    const lista = await resCartoes.json().catch(() => null);

    if (!resCartoes.ok || !lista?.success || !Array.isArray(lista.data)) {
      return json({ erro: 'Não foi possível listar os cartões no portal.' }, 502, request);
    }

    // 3) Saldo de cada cartão ativo (bloqueado não tem saldo a consultar)
    const cartoes = [];
    for (const item of lista.data) {
      const cartao = item?.cartaoSitpass ?? item;
      const cdId = cartao?.cdId;
      const crdSnr = cartao?.crdSnr;
      const situacao = cartao?.situacao ?? null;
      let saldo = null;
      let dataSaldo = null;

      if (situacao === 'ATIVO' && cdId != null && crdSnr != null) {
        const params = new URLSearchParams({ cdId: String(cdId), crdSnr: String(crdSnr) });
        const resSaldo = await fetch(`${API}/cartao/saldo?${params}`, { headers: headersAuth });
        const dadosSaldo = await resSaldo.json().catch(() => null);
        if (resSaldo.ok && dadosSaldo?.success) {
          saldo = dadosSaldo.data?.saldo ?? null;
          dataSaldo = dadosSaldo.data?.dataSaldo ?? null;
        }
      }

      cartoes.push({
        descricao: cartao?.descricao ?? item?.descricao ?? 'Bilhete Único',
        numero: cartao?.numero ?? null,
        cdId: cdId ?? null,
        crdSnr: crdSnr ?? null,
        nrVia: cartao?.nrVia ?? null,
        situacao,
        saldo,
        dataSaldo,
      });
    }

    return json({ ok: true, total: cartoes.length, cartoes }, 200, request);
  } catch (err) {
    return json({ erro: 'Não foi possível falar com o portal do SitPass. Tente novamente mais tarde.' }, 502, request);
  }
}

// ── Helpers (rota antiga) ────────────────────────────────────────────────────

/**
 * Extrai todos os cartões da página de listagem.
 * Cada cartão é um <form action=".../saldo"> com inputs hidden.
 */
function extractCartoes(html) {
  const cartoes = [];
  const blocoRegex = /<form[^>]*action="\/servicosonline\/consultasaldo\/cartoes\/saldo"[^>]*>([\s\S]*?)<\/form>/g;
  let bloco;

  while ((bloco = blocoRegex.exec(html)) !== null) {
    const conteudo = bloco[1];
    const cartao = {
      tipoParceria:    extractField(conteudo, 'tipoParceria'),
      cartaoId:        extractField(conteudo, 'cartaoId'),
      crdsnr:          extractField(conteudo, 'crdsnr'),
      cartaoDesignId:  extractField(conteudo, 'cartaoDesignId') ?? '6',
      cartaoDescricao: extractField(conteudo, 'cartaoDescricao'),
      cartaoNumero:    extractField(conteudo, 'cartaoNumero'),
    };
    // só inclui se tiver cartaoId (evita pegar forms que não são de cartão)
    if (cartao.cartaoId) {
      cartoes.push(cartao);
    }
  }

  return cartoes;
}

function extractField(html, name) {
  const m = html.match(new RegExp(`value="([^"]*)"\\s*name="${name}"`))
    || html.match(new RegExp(`name="${name}"\\s*value="([^"]*)"`));
  return m ? m[1] : '';
}

function json(data, status = 200, request = null) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...(request ? corsHeaders(request) : {}),
    },
  });
}
