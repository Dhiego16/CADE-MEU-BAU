// cade-meu-bau-alerts — Worker de alertas de ônibus do Cadê Meu Baú.
//
// Versionado no repo; o deploy é via API da Cloudflare:
//   PUT /accounts/{accountId}/workers/scripts/cade-meu-bau-alerts
//   (multipart: metadata + worker.js, declarando SÓ o binding ALERTS_KV —
//   os segredos VAPID NÃO vão no metadata: declará-los sem valor dá erro
//   10021; omitidos, os valores existentes são preservados).
//
// Fluxo: o app registra o alerta (POST /alerts) com a inscrição Web Push
// (PWA) ou com o token FCM (APK Android, subscription.fcmToken);
// a cada 2 min (cron) o Worker consulta /api/ponto e, quando o ônibus
// chega ao limiar, manda o push com os dados do ônibus (payload
// criptografado aes128gcm, RFC 8291) e apaga o alerta. O alerta dura 6h;
// depois disso expira sozinho no KV.
//
// Alerta recorrente (POST /ralerts): igual ao de uso único, mas vive até
// o usuário cancelar (sem expiração) e dispara no máximo 1x por dia, só
// nos dias da semana escolhidos (0=domingo .. 6=sábado, horário de
// Brasília). Ao disparar, grava `lastFiredDay` e mantém a chave.
//
// "Hora de sair": o alerta pode levar `walkMinutes` (tempo a pé até o
// ponto, em minutos). Com ele, o disparo acontece quando o ETA do ônibus
// fica menor ou igual ao tempo de caminhada — é a hora de sair de casa.
// Sem ele, vale o `thresholdMinutes` escolhido na criação.
//
// "Sugerir um ponto" (POST /sugerir-ponto): contribuição da comunidade
// para expandir a base de pontos. A sugestão validada fica na fila de
// moderação do KV com chave `sugestao:<timestamp>:<id>` (JSON com
// numero, lat, lng, referencia, criadoEm) — sem expiração. Moderação
// pelo Admin Cadê Meu Baú: GET /admin/sugestoes lista, POST
// /admin/sugestoes/aprovar e /recusar decidem — todos exigem o header
// X-Admin-Pin conferindo com o secret ADMIN_PIN do Worker (nunca na
// página). Aprovar publica no pontos.json do repo via API do GitHub
// usando o secret GITHUB_TOKEN do Worker; sem esse secret, a sugestão
// vira `aprovada:<...>` no KV para o assistente publicar. ATENÇÃO: a
// referência é texto livre de estranhos (dado hostil) — ao aprovar,
// monte o `nome` do ponto só com texto limpo (a limpeza daqui já tira
// marcação/aspas/controle e limita a 80 chars) e nunca renderize esse
// texto como HTML (popup do Leaflet injeta HTML).

const ALERT_TTL_SECONDS = 21600; // 6h

// Dia ('AAAA-MM-DD') e dia da semana (0=domingo .. 6=sábado) em Brasília
// (UTC-3), sem depender do fuso do runtime.
export function brasiliaParts(now = Date.now()) {
  const d = new Date(now - 3 * 3600 * 1000);
  return { date: d.toISOString().slice(0, 10), weekday: d.getUTCDay() };
}

// Decide se um alerta recorrente pode disparar neste instante: o dia da
// semana (Brasília) precisa estar em `days` e ainda não pode ter
// disparado hoje (`lastFiredDay` é 'AAAA-MM-DD' ou null).
export function shouldFireRecurring(days, lastFiredDay, now = Date.now()) {
  if (!Array.isArray(days) || !days.length) return false;
  const { date, weekday } = brasiliaParts(now);
  if (!days.includes(weekday)) return false;
  if (lastFiredDay === date) return false;
  return true;
}

// Próximo ônibus em minutos a partir de `horarios` (/api/ponto).
// null = sem previsão (sem horários, vazio ou 'SEM PREVISÃO').
export function nextBusMinutes(horarios) {
  if (!Array.isArray(horarios) || !horarios.length) return null;
  const proximo = String(horarios[0].proximo ?? '').trim();
  if (!proximo || proximo === 'SEM PREVISÃO') return null;
  if (proximo.toLowerCase().includes('agora')) return 0;
  const mins = parseInt(proximo.replace(/\D/g, ''), 10);
  return Number.isFinite(mins) ? mins : null;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

// ── CORS das rotas de sugestão/admin ──────────────────────────────────────
// Só origens do app e do Admin são ecoadas. Exceções deliberadas para o
// espaço Admin reserva (iframe sandbox no Muse): Origin "null" e
// hosts muse.ai continuam aceitos, senão o espaço quebra — o Admin
// principal hoje é admin.cademeubau.com.br (login Google). CORS não é
// autenticação: curl ignora CORS e Origin pode ser forjado fora do
// navegador; a proteção real é validação + limite por IP + moderação
// (sugerir) e PIN no servidor (admin). Apertar o CORS só impede que
// outros sites usem estas rotas a partir do navegador dos visitantes.
const ORIGENS_APP = [
  'https://cademeubau.com.br',
  'https://www.cademeubau.com.br',
  'https://cademeubau.vercel.app',
];
const ORIGENS_ADMIN = [
  'https://admin.cademeubau.com.br',
  'https://cade-meu-bau-admin.vercel.app',
];

function origemCorsPermitida(origin, permitidas) {
  if (!origin) return false;
  if (permitidas.includes(origin)) return true;
  try {
    const { hostname, protocol } = new URL(origin);
    if (hostname === 'muse.ai' || hostname.endsWith('.muse.ai')) return true;
    if ((hostname === 'localhost' || hostname === '127.0.0.1')
      && (protocol === 'http:' || protocol === 'https:')) return true;
  } catch { /* origem inválida */ }
  return false;
}

function headersCors(request, permitidas, methods, headers) {
  const origin = request.headers.get('Origin');
  const out = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': headers,
    'Vary': 'Origin',
  };
  if (origin === 'null') {
    // Iframe sandbox (espaço Admin reserva): sem origem ecoável.
    out['Access-Control-Allow-Origin'] = '*';
  } else if (origemCorsPermitida(origin, permitidas)) {
    out['Access-Control-Allow-Origin'] = origin;
  }
  // Origem de fora: sem Access-Control-Allow-Origin, o navegador
  // bloqueia a leitura/preflight. A resposta em si não muda.
  return out;
}

// ── "Sugerir um ponto" ────────────────────────────────────────────────────
function corsSugestao(request) {
  return headersCors(
    request, [...ORIGENS_APP, ...ORIGENS_ADMIN], 'POST, OPTIONS', 'Content-Type',
  );
}

function jsonSugestao(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsSugestao(request) },
  });
}

// Grande Goiânia — mesmo bbox de api/_osmPontos.js (REGIAO).
const REGIAO_SUGERIR_PONTO = { latMin: -17.15, latMax: -16.30, lngMin: -49.70, lngMax: -48.80 };

/**
 * Valida e limpa uma sugestão de ponto. Repetição proposital da
 * validação do app (utils/sugerirPonto.ts): quem chama o Worker direto
 * não passa pelo app. A referência é texto livre de estranhos (dado
 * hostil): sem marcação, aspas, barra invertida nem controle, até 80
 * caracteres — e nunca deve ser renderizada como HTML. (Exportada
 * para teste.)
 */
export function validarSugestaoPonto(corpo) {
  const numeroTexto = String(corpo?.numero ?? '').trim();
  if (!/^\d{4,5}$/.test(numeroTexto)) {
    return { ok: false, erro: 'Digite o número do ponto como está na placa (4 ou 5 dígitos).' };
  }
  const lat = corpo?.lat;
  const lng = corpo?.lng;
  const dentro = typeof lat === 'number' && typeof lng === 'number'
    && Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= REGIAO_SUGERIR_PONTO.latMin && lat <= REGIAO_SUGERIR_PONTO.latMax
    && lng >= REGIAO_SUGERIR_PONTO.lngMin && lng <= REGIAO_SUGERIR_PONTO.lngMax;
  if (!dentro) {
    return { ok: false, erro: 'Localização fora da região de Goiânia ou inválida.' };
  }
  const referencia = String(corpo?.referencia ?? '')
    .replace(/[\u0000-\u001f<>"'`&\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return {
    ok: true,
    dados: {
      numero: numeroTexto.padStart(5, '0'),
      lat: Math.round(lat * 1e6) / 1e6,
      lng: Math.round(lng * 1e6) / 1e6,
      referencia,
    },
  };
}

// Limite de sugestões por IP: 5 por hora. Contagem aproximada no KV,
// mesmo padrão do limite do Worker do SitPass.
const LIMITE_SUGESTOES = 5;
const JANELA_SUGESTOES_SEGUNDOS = 3600;

async function excedeuLimiteSugestoes(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'sem-ip';
  const chave = `rl:sugerir-ponto:${ip}`;
  try {
    const atual = Number(await env.ALERTS_KV.get(chave)) || 0;
    if (atual >= LIMITE_SUGESTOES) return true;
    await env.ALERTS_KV.put(chave, String(atual + 1), {
      expirationTtl: JANELA_SUGESTOES_SEGUNDOS,
    });
    return false;
  } catch {
    return false; // KV fora do ar não pode derrubar a sugestão
  }
}

// Marcador de versao da fila: muda a cada sugestao nova/decidida. O
// Admin confere so esta chave (1 leitura) a cada poucos segundos e so
// lista a fila inteira quando ela muda — list() no KV free e limitado.
async function marcarVersaoSugestoes(env) {
  try { await env.ALERTS_KV.put('sugestoes:versao', `${Date.now()}:${crypto.randomUUID().slice(0, 8)}`); } catch {}
}

async function sugerirPonto(request, env) {
  if (!env.ALERTS_KV) return jsonSugestao({ erro: 'KV não configurado' }, 500, request);
  if (await excedeuLimiteSugestoes(request, env)) {
    return jsonSugestao(
      { erro: 'Muitas sugestões seguidas. Aguarde um pouco e tente de novo.' },
      429, request,
    );
  }
  let corpo;
  try {
    corpo = await request.json();
  } catch {
    return jsonSugestao({ erro: 'Pedido inválido.' }, 400, request);
  }
  const validacao = validarSugestaoPonto(corpo);
  if (!validacao.ok) return jsonSugestao({ erro: validacao.erro }, 400, request);

  const id = crypto.randomUUID().slice(0, 8);
  const key = `sugestao:${Date.now()}:${id}`;
  const dados = { ...validacao.dados, criadoEm: new Date().toISOString() };
  // Metadata na chave: a listagem do Admin lê tudo do list(), sem um
  // KV.get por sugestão (limite de subrequests por invocação no free).
  await env.ALERTS_KV.put(key, JSON.stringify(dados), {
    metadata: metadataSugestao(dados),
  });
  await marcarVersaoSugestoes(env);
  return jsonSugestao({ ok: true }, 200, request);
}

// ── Moderação de sugestões (Admin) ───────────────────────────────────────
// Endpoints administrativos exigem PIN (header X-Admin-Pin) conferindo
// com o secret ADMIN_PIN. O Admin é página estática: nenhum segredo vai
// embutido nela; o PIN fica só no aparelho do Dhiego e o token do GitHub
// (secret GITHUB_TOKEN, opcional) só no Worker.
export function pinConfere(recebido, esperado) {
  if (!esperado || typeof recebido !== 'string' || !recebido) return false;
  // Comparação em tempo constante (sem vazar posição do erro).
  let diff = recebido.length ^ esperado.length;
  const n = Math.max(recebido.length, esperado.length);
  for (let i = 0; i < n; i++) {
    diff |= (recebido.charCodeAt(i % recebido.length) || 0)
      ^ (esperado.charCodeAt(i % esperado.length) || 0);
  }
  return diff === 0;
}

export function nomePontoAprovado(dados) {
  const ref = String(dados?.referencia ?? '').trim();
  return ref ? `${ref} (${dados.numero})` : `Ponto ${dados.numero}`;
}

function corsAdmin(request) {
  // Só o Admin (subdomínio + endereço temporário) e o espaço reserva
  // (sandbox/muse.ai, ver headersCors). PIN continua exigido sempre.
  return headersCors(
    request, ORIGENS_ADMIN, 'GET, POST, OPTIONS', 'Content-Type, X-Admin-Pin',
  );
}

function jsonAdmin(data, status, request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsAdmin(request) },
  });
}

async function adminAutorizado(request, env) {
  if (!env.ADMIN_PIN) return false;
  const ip = request.headers.get('CF-Connecting-IP') || 'sem-ip';
  const chave = `rl:admin:${ip}`;
  try {
    const tentativas = Number(await env.ALERTS_KV.get(chave)) || 0;
    if (tentativas >= 20) return false;
    if (!pinConfere(request.headers.get('X-Admin-Pin'), env.ADMIN_PIN)) {
      await env.ALERTS_KV.put(chave, String(tentativas + 1), { expirationTtl: 3600 });
      return false;
    }
    return true;
  } catch {
    return pinConfere(request.headers.get('X-Admin-Pin'), env.ADMIN_PIN);
  }
}

// Resumo da sugestão guardado como metadata da chave no KV (limite de
// 1024 bytes; referencia já vem limpa e limitada a 80 chars). Com isso
// a listagem do Admin não faz um KV.get por sugestão — no plano free
// são 50 subrequests por invocação, e uma fila com ~50 pendentes
// quebrava o /admin/sugestoes. Exportada para teste.
export function metadataSugestao(dados) {
  return {
    numero: dados.numero, lat: dados.lat, lng: dados.lng,
    referencia: dados.referencia ?? '', criadoEm: dados.criadoEm ?? null,
  };
}

// Sugestões antigas, gravadas antes da metadata, ainda precisam de
// KV.get na listagem. Teto para nunca estourar o limite de
// subrequests: se houver mais antigas que isso, a resposta marca
// truncado e o resto aparece conforme as primeiras forem decididas
// (nada expira nem é apagado).
const LIMITE_GETS_LEGADO = 40;

async function listarSugestoesAdmin(request, env) {
  const pendentes = [];
  let getsLegado = 0;
  let truncado = false;
  for (const prefixo of ['sugestao:', 'aprovada:']) {
    const list = await env.ALERTS_KV.list({ prefix: prefixo, limit: 1000 });
    if (list.list_complete === false) truncado = true;
    for (const { name, metadata } of list.keys) {
      let dados = metadata?.numero ? metadata : null;
      if (!dados) {
        if (getsLegado >= LIMITE_GETS_LEGADO) { truncado = true; continue; }
        getsLegado += 1;
        dados = await env.ALERTS_KV.get(name, 'json');
      }
      if (dados) {
        pendentes.push({
          key: name,
          status: prefixo === 'aprovada:' ? 'aprovada' : 'pendente',
          numero: dados.numero, lat: dados.lat, lng: dados.lng,
          referencia: dados.referencia ?? '', criadoEm: dados.criadoEm ?? null,
        });
      }
    }
  }
  pendentes.sort((a, b) => String(a.criadoEm ?? '').localeCompare(String(b.criadoEm ?? '')));
  const versao = await env.ALERTS_KV.get('sugestoes:versao');
  return jsonAdmin({ ok: true, sugestoes: pendentes, truncado, versao }, 200, request);
}

function b64DeTexto(texto) {
  const bytes = new TextEncoder().encode(texto);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function textoDeB64(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// Publica o ponto aprovado no pontos.json do repo via API do GitHub.
// Retorna 'publicado', 'ja-existia' ou lança erro.
async function publicarPontoNoRepo(env, dados) {
  const headers = {
    'Authorization': `Bearer ${env.GITHUB_TOKEN}`,
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'cade-meu-bau-alerts',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const url = 'https://api.github.com/repos/Dhiego16/CADE-MEU-BAU/contents/pontos.json';
  const atual = await fetch(url, { headers });
  if (!atual.ok) throw new Error(`GitHub leu pontos.json: ${atual.status}`);
  const arquivo = await atual.json();
  const pontos = JSON.parse(textoDeB64(arquivo.content));
  if (pontos.some((p) => p.id === dados.numero)) return 'ja-existia';
  pontos.push({
    id: dados.numero, lat: dados.lat, lng: dados.lng,
    nome: nomePontoAprovado(dados),
  });
  const put = await fetch(url, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: `feat: ponto ${dados.numero} aprovado no admin`,
      content: b64DeTexto(`${JSON.stringify(pontos, null, 2)}\n`),
      sha: arquivo.sha,
    }),
  });
  if (!put.ok) throw new Error(`GitHub gravou pontos.json: ${put.status}`);
  return 'publicado';
}

async function decidirSugestaoAdmin(request, env, aprovar) {
  let corpo;
  try { corpo = await request.json(); } catch {
    return jsonAdmin({ erro: 'Pedido inválido.' }, 400, request);
  }
  const key = String(corpo?.key ?? '');
  if (!/^(sugestao|aprovada):\d+:[a-z0-9]+$/i.test(key)) {
    return jsonAdmin({ erro: 'Sugestão inválida.' }, 400, request);
  }
  const dados = await env.ALERTS_KV.get(key, 'json');
  if (!dados) return jsonAdmin({ erro: 'Sugestão não encontrada.' }, 404, request);

  if (!aprovar) {
    await env.ALERTS_KV.delete(key);
    await marcarVersaoSugestoes(env);
    return jsonAdmin({ ok: true, recusada: true }, 200, request);
  }

  const validacao = validarSugestaoPonto(dados);
  if (!validacao.ok) return jsonAdmin({ erro: validacao.erro }, 400, request);

  if (env.GITHUB_TOKEN) {
    try {
      const resultado = await publicarPontoNoRepo(env, validacao.dados);
      await env.ALERTS_KV.delete(key);
      await marcarVersaoSugestoes(env);
      return jsonAdmin(
        { ok: true, publicado: resultado === 'publicado', jaExistia: resultado === 'ja-existia' },
        200, request,
      );
    } catch (err) {
      console.error('Falha publicando ponto aprovado:', err.message);
      return jsonAdmin(
        { erro: 'Não consegui publicar no app agora. A sugestão continua na fila.' },
        502, request,
      );
    }
  }

  // Sem token do GitHub no Worker: marca aprovada para o assistente
  // publicar (a rotina de vigilância lê chaves aprovada:).
  if (!key.startsWith('aprovada:')) {
    await env.ALERTS_KV.put(`aprovada:${key.slice('sugestao:'.length)}`,
      JSON.stringify({ ...dados, aprovadoEm: new Date().toISOString() }),
      { metadata: metadataSugestao(dados) });
    await env.ALERTS_KV.delete(key);
  }
  await marcarVersaoSugestoes(env);
  return jsonAdmin({ ok: true, publicado: false, aguardandoPublicacao: true }, 200, request);
}

async function adminSugestoes(request, env, url) {
  if (!env.ALERTS_KV) return jsonAdmin({ erro: 'KV não configurado' }, 500, request);
  if (!env.ADMIN_PIN) {
    return jsonAdmin({ erro: 'PIN do admin não configurado no servidor.' }, 503, request);
  }
  if (!(await adminAutorizado(request, env))) {
    return jsonAdmin({ erro: 'PIN incorreto.' }, 401, request);
  }
  if (url.pathname === '/admin/sugestoes/versao' && request.method === 'GET') {
    const versao = await env.ALERTS_KV.get('sugestoes:versao');
    return jsonAdmin({ ok: true, versao }, 200, request);
  }
  if (url.pathname === '/admin/sugestoes' && request.method === 'GET') {
    return listarSugestoesAdmin(request, env);
  }
  if (url.pathname === '/admin/sugestoes/aprovar' && request.method === 'POST') {
    return decidirSugestaoAdmin(request, env, true);
  }
  if (url.pathname === '/admin/sugestoes/recusar' && request.method === 'POST') {
    return decidirSugestaoAdmin(request, env, false);
  }
  return jsonAdmin({ erro: 'Not found' }, 404, request);
}


function concatBytes(...parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

function textBytes(str) {
  return new TextEncoder().encode(str);
}

async function hmacSha256(keyBytes, data) {
  const key = await crypto.subtle.importKey(
    'raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, data));
}

// HKDF-Expand de um único bloco (L <= 32): T(1) = HMAC(PRK, info || 0x01)
async function hkdfExpand(prk, info, length) {
  const t = await hmacSha256(prk, concatBytes(info, new Uint8Array([1])));
  return t.slice(0, length);
}

// Cifra o payload para a inscrição Web Push (RFC 8291 / RFC 8188, aes128gcm).
// Retorna { body, headers } ou null quando a inscrição não tem as chaves
// (nesse caso o chamador manda o push sem payload e o service worker
// mostra a mensagem genérica). opts.asKeyPair / opts.salt existem só
// para os testes (vetores da RFC 8291, Apêndice A).
export async function encryptWebPush(subscription, plaintext, opts = {}) {
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  if (!p256dh || !auth) return null;

  const uaPublic = b64decode(p256dh);
  const authSecret = b64decode(auth);
  if (uaPublic.length !== 65 || authSecret.length !== 16) return null;

  const asKeyPair = opts.asKeyPair ?? await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']
  );
  const asPublic = new Uint8Array(
    await crypto.subtle.exportKey('raw', asKeyPair.publicKey)
  );
  const uaPublicKey = await crypto.subtle.importKey(
    'raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []
  );
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey }, asKeyPair.privateKey, 256
  ));

  // RFC 8291 §3.3: combina o segredo ECDH com o auth secret (HKDF)
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(textBytes('WebPush: info'), new Uint8Array([0]), uaPublic, asPublic);
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  // RFC 8188: CEK e nonce a partir do salt
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmacSha256(salt, ikm);
  const cek = await hkdfExpand(prk, concatBytes(textBytes('Content-Encoding: aes128gcm'), new Uint8Array([0])), 16);
  const nonce = await hkdfExpand(prk, concatBytes(textBytes('Content-Encoding: nonce'), new Uint8Array([0])), 12);

  // Texto + delimitador 0x02 (RFC 8188); sem padding extra
  const plain = concatBytes(textBytes(plaintext), new Uint8Array([2]));
  const cekKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce }, cekKey, plain
  ));

  // Cabeçalho: salt(16) + rs(4, big-endian, 4096) + tamanho da chave(1) + chave pública(65)
  const rs = new Uint8Array([0, 0, 0x10, 0x00]);
  const body = concatBytes(salt, rs, new Uint8Array([asPublic.length]), asPublic, ciphertext);

  return {
    body,
    headers: {
      'Content-Encoding': 'aes128gcm',
      'Encryption': `salt=${bufToB64(salt)}`,
      'Crypto-Key': `dh=${bufToB64(asPublic)}`,
    },
  };
}

// Separa as chaves do KV por tipo de alerta, a partir de UMA única
// listagem. (Exportada para teste.)
export function splitAlertKeys(names) {
  const oneShot = [];
  const recurring = [];
  for (const name of names) {
    if (name.startsWith('alert:')) oneShot.push(name);
    else if (name.startsWith('ralert:')) recurring.push(name);
  }
  return { oneShot, recurring };
}

// Uma única listagem por execução do cron: antes, os alertas de uso
// único e os recorrentes listavam separados (2 lists/execução, ~1.440/dia
// com o cron a cada 2 min, acima do limite gratuito de 1.000 listas/dia
// do KV). Sem prefixo, 1 list cobre os dois tipos (~720/dia).
async function checkAllAlerts(env) {
  if (!env.ALERTS_KV) { console.error('KV não configurado'); return; }
  const list = await env.ALERTS_KV.list();
  if (!list.keys.length) return;
  const { oneShot, recurring } = splitAlertKeys(list.keys.map(({ name }) => name));
  await Promise.all([
    checkOneShotAlerts(env, oneShot),
    checkRecurringAlerts(env, recurring),
  ]);
}

async function checkOneShotAlerts(env, names) {
  await Promise.all(names.map(async (name) => {
    const raw = await env.ALERTS_KV.get(name, 'json');
    if (!raw) return;

    const { subscription, stopId, lineNumber, thresholdMinutes } = raw;

    try {
      const res = await fetch(
        `https://cademeubau.com.br/api/ponto?ponto=${stopId}&linha=${lineNumber}`
      );
      if (!res.ok) return;
      const data = await res.json();
      const mins = nextBusMinutes(data?.horarios);
      if (mins === null) return;

      if (mins <= thresholdMinutes) {
        const msg = mins === 0
          ? `O baú ${lineNumber} está chegando AGORA no ponto ${stopId}!`
          : `O baú ${lineNumber} chega em ${mins} min no ponto ${stopId}!`;

        const status = await sendPush(env, subscription, 'Baú chegando!', msg, {
          url: `/?ponto=${stopId}&linha=${lineNumber}`,
        });

        // Apaga só quando o push foi aceito (2xx) ou a inscrição morreu
        // (404/410 — não adianta tentar de novo). Em outro erro (5xx,
        // rede), mantém o alerta para tentar de novo no próximo minuto.
        if ((status >= 200 && status < 300) || status === 404 || status === 410) {
          await env.ALERTS_KV.delete(name);
        } else {
          console.error(`Push falhou (status ${status}), alerta ${name} mantido para nova tentativa`);
        }
      }
    } catch (err) {
      console.error(`Erro checando alerta ${name}:`, err.message);
    }
  }));
}

// Limiar efetivo do alerta recorrente: com tempo de caminhada ("hora de
// sair"), dispara quando o ETA fica menor ou igual ao tempo a pé; sem ele,
// vale o limiar em minutos escolhido na criação. (Exportada para teste.)
export function limiarEfetivo(alerta) {
  const walk = Number(alerta?.walkMinutes) || 0;
  return walk > 0 ? walk : Number(alerta?.thresholdMinutes) || 0;
}

// Título e texto do push do alerta recorrente. Com tempo de caminhada, o
// aviso é "hora de sair" e diz quanto tempo a pé até o ponto.
// (Exportada para teste.)
export function mensagemAlertaRecorrente(alerta, mins) {
  const { lineNumber, stopId } = alerta;
  const walk = Number(alerta?.walkMinutes) || 0;
  if (walk > 0) {
    if (mins === 0) return { title: 'Hora de sair!', body: `O baú ${lineNumber} está chegando AGORA no ponto ${stopId} — saia já!` };
    return { title: 'Hora de sair!', body: `O baú ${lineNumber} chega em ${mins} min no ponto ${stopId} — você leva ~${walk} min a pé.` };
  }
  if (mins === 0) return { title: 'Baú chegando!', body: `O baú ${lineNumber} está chegando AGORA no ponto ${stopId}!` };
  return { title: 'Baú chegando!', body: `O baú ${lineNumber} chega em ${mins} min no ponto ${stopId}!` };
}

// Alertas recorrentes: disparam no máximo 1x por dia, só nos dias da
// semana escolhidos. Ao disparar, grava `lastFiredDay` e MANTÉM a chave
// (o alerta vive até o usuário cancelar). Sem previsão, pula.
async function checkRecurringAlerts(env, names) {
  await Promise.all(names.map(async (name) => {
    const raw = await env.ALERTS_KV.get(name, 'json');
    if (!raw) return;

    const { subscription, stopId, lineNumber, days } = raw;
    if (!shouldFireRecurring(days, raw.lastFiredDay ?? null)) return;

    try {
      const res = await fetch(
        `https://cademeubau.com.br/api/ponto?ponto=${stopId}&linha=${lineNumber}`
      );
      if (!res.ok) return;
      const data = await res.json();
      const mins = nextBusMinutes(data?.horarios);
      if (mins === null) return;

      if (mins <= limiarEfetivo(raw)) {
        const { title, body } = mensagemAlertaRecorrente(raw, mins);
        const status = await sendPush(env, subscription, title, body, {
          url: `/?ponto=${stopId}&linha=${lineNumber}`,
        });

        if (status >= 200 && status < 300) {
          // Marca o dia do disparo e mantém o alerta para os próximos dias
          await env.ALERTS_KV.put(name, JSON.stringify({
            ...raw, lastFiredDay: brasiliaParts().date,
          }));
        } else if (status === 404 || status === 410) {
          // Inscrição morta: o recorrente nunca mais dispara — remove
          await env.ALERTS_KV.delete(name);
        } else {
          console.error(`Push falhou (status ${status}), alerta recorrente ${name} mantido para nova tentativa`);
        }
      }
    } catch (err) {
      console.error(`Erro checando alerta recorrente ${name}:`, err.message);
    }
  }));
}

// Confirmação imediata ao criar alerta: cai na hora pelo mesmo canal do
// alerta (FCM no APK, Web Push no PWA), para a pessoa saber que marcou
// e que a notificação está liberada. Sem emoji, padrão do app.
// (Exportadas para teste.)
export function mensagemConfirmacaoAlerta(alerta) {
  const { lineNumber, stopId, thresholdMinutes } = alerta;
  return {
    title: 'Alerta configurado!',
    body: `Linha ${lineNumber} no ponto ${stopId}: avisamos quando o baú estiver a ${thresholdMinutes} min — mesmo com o app fechado.`,
  };
}

const NOMES_DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export function mensagemConfirmacaoRecorrente(alerta) {
  const { lineNumber, stopId, thresholdMinutes, days } = alerta;
  const walk = Number(alerta?.walkMinutes) || 0;
  const quando = Array.isArray(days) && days.length >= 7
    ? 'todos os dias'
    : `toda ${(days ?? []).map(d => NOMES_DIAS[d]).filter(Boolean).join(', ')}`;
  if (walk > 0) {
    return {
      title: 'Alerta "hora de sair" criado!',
      body: `Linha ${lineNumber} no ponto ${stopId}, ${quando}: avisamos quando o baú estiver a ~${walk} min — a hora de sair de casa.`,
    };
  }
  return {
    title: 'Alerta todo dia criado!',
    body: `Linha ${lineNumber} no ponto ${stopId}, ${quando}: avisamos quando o baú estiver a ${thresholdMinutes} min.`,
  };
}

// Manda a confirmação sem derrubar a criação do alerta se o push falhar.
async function enviarConfirmacao(env, subscription, mensagem, alerta) {
  try {
    const status = await sendPush(env, subscription, mensagem.title, mensagem.body, {
      url: `/?ponto=${alerta.stopId}&linha=${alerta.lineNumber}`,
    });
    return status >= 200 && status < 300;
  } catch (err) {
    console.error('Falha enviando confirmação do alerta:', err.message);
    return false;
  }
}

async function sendPush(env, subscription, title, body, data = {}) {
  // APK Android: token FCM em vez de inscrição Web Push.
  if (subscription?.fcmToken) {
    return sendFcm(env, subscription.fcmToken, title, body, data);
  }
  const jwt = await buildVapidJwt(env, subscription.endpoint);
  const payload = JSON.stringify({ title, body, url: data.url ?? '/' });

  // Tenta mandar com os dados do ônibus criptografados; se não der
  // (inscrição sem chaves ou erro na cifra), manda sem payload e o
  // service worker mostra a mensagem genérica — o push nunca falha
  // por causa da criptografia.
  let encrypted = null;
  try {
    encrypted = await encryptWebPush(subscription, payload);
  } catch (err) {
    console.error('Falha cifrando push, mandando sem payload:', err.message);
  }

  try {
    const res = await fetch(subscription.endpoint, {
      method: 'POST',
      headers: encrypted
        ? {
            'Authorization': jwt,
            'TTL': '60',
            ...encrypted.headers,
            'Content-Length': String(encrypted.body.length),
          }
        : {
            'Authorization': jwt,
            'TTL': '60',
            'Content-Length': '0',
          },
      body: encrypted ? encrypted.body : undefined,
    });

    console.log('Push enviado, status:', res.status);
    return res.status;
  } catch (err) {
    console.error('Falha enviando push:', err.message);
    return 0;
  }
}


// ── Firebase Cloud Messaging (APK Android) ─────────────────────────────
// Envia pelo FCM HTTP v1 usando a conta de serviço do projeto
// cademeubau-login, guardada como secret FCM_SERVICE_ACCOUNT do Worker
// (JSON completo da chave, nunca no código). Sem o secret, devolve 0 e
// o alerta é mantido para nova tentativa, sem afetar o Web Push.

// Monta a mensagem FCM v1. (Exportada para teste.)
export function montarMensagemFcm(token, title, body, data = {}) {
  return {
    message: {
      token,
      notification: { title, body },
      data: { url: data.url ?? '/' },
      android: {
        priority: 'high',
        ttl: '60s',
        notification: {
          channel_id: 'alertas',
          default_sound: true,
          // Ícone pequeno monocromático do ônibus (drawable da casca,
          // gerado em scripts/android_preparar.py) tingido de amarelo;
          // sem isto o Android mostra um círculo genérico. A imagem é
          // a logo oficial em 512px, exibida ao expandir a notificação.
          icon: 'ic_stat_onibus',
          color: '#FACC15',
          image: 'https://cademeubau.com.br/icons/icon-512x512.png',
        },
      },
    },
  };
}

// Lê a conta de serviço do secret (aceita JSON puro ou entre aspas).
// (Exportada para teste.)
export function lerContaServicoFcm(bruto) {
  if (!bruto) return null;
  try {
    let dados = JSON.parse(bruto);
    if (typeof dados === 'string') dados = JSON.parse(dados);
    if (!dados.client_email || !dados.private_key || !dados.project_id) return null;
    return dados;
  } catch {
    return null;
  }
}

let fcmTokenCache = { valor: null, expiraEm: 0 };

async function tokenAcessoFcm(env) {
  const agora = Date.now();
  if (fcmTokenCache.valor && fcmTokenCache.expiraEm > agora + 60000) {
    return fcmTokenCache.valor;
  }
  const conta = lerContaServicoFcm(env.FCM_SERVICE_ACCOUNT);
  if (!conta) return null;

  const iat = Math.floor(agora / 1000);
  const unsigned = `${jsonToB64({ alg: 'RS256', typ: 'JWT' })}.${jsonToB64({
    iss: conta.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat,
    exp: iat + 3600,
  })}`;
  const chave = await importarChavePkcs8(conta.private_key);
  const assinatura = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(unsigned),
  );
  const jwt = `${unsigned}.${bufToB64(assinatura)}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!res.ok) {
    console.error('FCM: falha obtendo token OAuth, status', res.status);
    return null;
  }
  const dados = await res.json();
  fcmTokenCache = {
    valor: dados.access_token,
    expiraEm: agora + (dados.expires_in ?? 3600) * 1000,
  };
  return dados.access_token;
}

async function importarChavePkcs8(pem) {
  const base64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s/g, '');
  const binario = atob(base64);
  const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
  return crypto.subtle.importKey(
    'pkcs8', bytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false, ['sign'],
  );
}

async function sendFcm(env, token, title, body, data = {}) {
  const conta = lerContaServicoFcm(env.FCM_SERVICE_ACCOUNT);
  if (!conta) {
    console.error('FCM: secret FCM_SERVICE_ACCOUNT não configurado');
    return 0;
  }
  try {
    const acesso = await tokenAcessoFcm(env);
    if (!acesso) return 0;
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${conta.project_id}/messages:send`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${acesso}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(montarMensagemFcm(token, title, body, data)),
      },
    );
    console.log('Push FCM enviado, status:', res.status);
    if (res.ok) return res.status;
    // Token morto (app desinstalado/registro inválido): devolve 410 para
    // o chamador apagar o alerta, igual ao Web Push 404/410.
    const texto = await res.text().catch(() => '');
    if (res.status === 404 || texto.includes('UNREGISTERED')) return 410;
    console.error('FCM: envio recusado', res.status, texto.slice(0, 200));
    return res.status;
  } catch (err) {
    console.error('Falha enviando push FCM:', err.message);
    return 0;
  }
}

async function buildVapidJwt(env, endpoint) {
  const audience = new URL(endpoint).origin;
  const now = Math.floor(Date.now() / 1000);

  const header = jsonToB64({ typ: 'JWT', alg: 'ES256' });
  const payload = jsonToB64({
    aud: audience,
    exp: now + 43200,
    sub: 'mailto:admin@cademeubau.app',
  });

  const unsigned = `${header}.${payload}`;
  const privateKey = await importVapidPrivateKey(env.VAPID_PRIVATE_KEY);
  const signatureBuffer = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    new TextEncoder().encode(unsigned)
  );

  const signature = bufToB64(signatureBuffer);
  return `vapid t=${unsigned}.${signature}, k=${env.VAPID_PUBLIC_KEY}`;
}

async function importVapidPrivateKey(b64url) {
  const raw = b64decode(b64url);
  const pkcs8Header = new Uint8Array([
    0x30, 0x41, 0x02, 0x01, 0x00, 0x30, 0x13,
    0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
    0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07,
    0x04, 0x27, 0x30, 0x25, 0x02, 0x01, 0x01, 0x04, 0x20,
  ]);
  const pkcs8 = new Uint8Array(pkcs8Header.length + raw.length);
  pkcs8.set(pkcs8Header);
  pkcs8.set(raw, pkcs8Header.length);
  return crypto.subtle.importKey(
    'pkcs8',
    pkcs8,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
}

function jsonToB64(obj) {
  return bufToB64(new TextEncoder().encode(JSON.stringify(obj)));
}

function bufToB64(buf) {
  const bytes = new Uint8Array(buf);
  let str = '';
  bytes.forEach(b => str += String.fromCharCode(b));
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function b64decode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded.padEnd(padded.length + (4 - padded.length % 4) % 4, '='));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

// Inscrição válida: Web Push (endpoint https) ou token FCM do APK.
// (Exportada para teste.)
export function inscricaoValida(subscription) {
  if (!subscription || typeof subscription !== 'object') return false;
  if (typeof subscription.fcmToken === 'string') {
    return subscription.fcmToken.length >= 20 && subscription.fcmToken.length <= 4096;
  }
  return typeof subscription.endpoint === 'string'
    && subscription.endpoint.startsWith('https://');
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(checkAllAlerts(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);

    // "Sugerir um ponto": CORS só app/Admin/espaço reserva (ver acima),
    // com validação + limite por IP + moderação manual segurando o spam.
    if (url.pathname === '/sugerir-ponto') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { headers: corsSugestao(request) });
      }
      if (request.method === 'POST') return sugerirPonto(request, env);
      return jsonSugestao({ erro: 'Not found' }, 404, request);
    }

    // Moderação de sugestões (Admin): PIN obrigatório (ver acima).
    if (url.pathname.startsWith('/admin/')) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { headers: corsAdmin(request) });
      }
      return adminSugestoes(request, env, url);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': '*',
        },
      });
    }

    if (url.pathname === '/vapid-public-key' && request.method === 'GET') {
      return json({ key: env.VAPID_PUBLIC_KEY });
    }

    if (url.pathname === '/alerts' && request.method === 'POST') {
      try {
        if (!env.ALERTS_KV) return json({ erro: 'KV não configurado' }, 500);
        const { subscription, stopId, lineNumber, thresholdMinutes } = await request.json();
        if (!inscricaoValida(subscription) || !stopId || !lineNumber || !thresholdMinutes) {
          return json({ erro: 'Dados incompletos' }, 400);
        }
        const key = `alert:${stopId}:${lineNumber}:${Date.now()}`;
        await env.ALERTS_KV.put(key, JSON.stringify({
          subscription, stopId, lineNumber, thresholdMinutes,
        }), { expirationTtl: ALERT_TTL_SECONDS });
        const confirmacaoEnviada = await enviarConfirmacao(
          env, subscription,
          mensagemConfirmacaoAlerta({ stopId, lineNumber, thresholdMinutes }),
          { stopId, lineNumber },
        );
        return json({ ok: true, key, confirmacaoEnviada });
      } catch (err) {
        return json({ erro: err.message }, 500);
      }
    }

    // Quais alertas de uma vez ainda vivem no KV. O app consulta ao
    // abrir para tirar da lista local o que já disparou/expirou aqui.
    if (url.pathname === '/alerts/status' && request.method === 'POST') {
      try {
        if (!env.ALERTS_KV) return json({ erro: 'KV não configurado' }, 500);
        const { keys } = await request.json();
        if (!Array.isArray(keys) || keys.length > 50
          || !keys.every(k => typeof k === 'string' && k.startsWith('alert:'))) {
          return json({ erro: 'Dados incompletos' }, 400);
        }
        const ativas = [];
        for (const key of keys) {
          if (await env.ALERTS_KV.get(key)) ativas.push(key);
        }
        return json({ ok: true, ativas });
      } catch (err) {
        return json({ erro: err.message }, 500);
      }
    }

    if (url.pathname === '/alerts' && request.method === 'DELETE') {
      try {
        if (!env.ALERTS_KV) return json({ erro: 'KV não configurado' }, 500);
        const { key } = await request.json();
        if (!key) return json({ erro: 'key obrigatório' }, 400);
        await env.ALERTS_KV.delete(key);
        return json({ ok: true });
      } catch (err) {
        return json({ erro: err.message }, 500);
      }
    }

    // ── Alertas recorrentes (todo dia) ──────────────────────────────────
    // Vivem até o usuário cancelar: sem expiração no KV.
    if (url.pathname === '/ralerts' && request.method === 'POST') {
      try {
        if (!env.ALERTS_KV) return json({ erro: 'KV não configurado' }, 500);
        const { subscription, stopId, lineNumber, thresholdMinutes, days, walkMinutes } = await request.json();
        const daysOk = Array.isArray(days) && days.length > 0
          && days.every(d => Number.isInteger(d) && d >= 0 && d <= 6);
        // Tempo a pé ("hora de sair"): opcional, de 1 a 60 min.
        const walkOk = walkMinutes === undefined || walkMinutes === null
          || (Number.isInteger(walkMinutes) && walkMinutes >= 1 && walkMinutes <= 60);
        if (!inscricaoValida(subscription) || !stopId || !lineNumber || !thresholdMinutes || !daysOk || !walkOk) {
          return json({ erro: 'Dados incompletos' }, 400);
        }
        const key = `ralert:${stopId}:${lineNumber}:${Date.now()}`;
        await env.ALERTS_KV.put(key, JSON.stringify({
          subscription, stopId, lineNumber, thresholdMinutes, days, lastFiredDay: null,
          ...(walkMinutes ? { walkMinutes } : {}),
        }));
        const confirmacaoEnviada = await enviarConfirmacao(
          env, subscription,
          mensagemConfirmacaoRecorrente({ stopId, lineNumber, thresholdMinutes, days, walkMinutes }),
          { stopId, lineNumber },
        );
        return json({ ok: true, key, confirmacaoEnviada });
      } catch (err) {
        return json({ erro: err.message }, 500);
      }
    }

    if (url.pathname === '/ralerts' && request.method === 'DELETE') {
      try {
        if (!env.ALERTS_KV) return json({ erro: 'KV não configurado' }, 500);
        const { key } = await request.json();
        if (!key) return json({ erro: 'key obrigatório' }, 400);
        await env.ALERTS_KV.delete(key);
        return json({ ok: true });
      } catch (err) {
        return json({ erro: err.message }, 500);
      }
    }

    return json({ erro: 'Not found' }, 404);
  },
};
