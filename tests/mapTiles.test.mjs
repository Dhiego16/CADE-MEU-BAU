import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('tiles vêm pela própria origem (/api/tiles) com crédito OpenStreetMap', () => {
  const util = read('utils/mapTiles.ts');
  assert.match(util, /'\/api\/tiles\?z=\{z\}&x=\{x\}&y=\{y\}'/);
  assert.match(util, /© <a href="https:\/\/www\.openstreetmap\.org\/copyright"[^>]*>OpenStreetMap<\/a>/);
  assert.ok(!util.includes('Tiles © Esri'));
  assert.ok(!util.includes('cartocdn'));
});

test('nenhum mapa usa tile.openstreetmap.org direto e todos usam a constante', () => {
  for (const f of ['hooks/useMapLogic.ts','components/tabs/MapTab.tsx','components/TripModeOverlay.tsx','components/RouteMap.tsx','components/MiniMap.tsx']) {
    const s = read(f);
    assert.ok(!s.includes('tile.openstreetmap.org'), f);
    assert.match(s, /L\.tileLayer\(MAP_TILE_URL, MAP_TILE_OPTIONS\)/, f);
  }
});

test('CSP não precisa liberar servidor de tiles de terceiro', () => {
  const vercel = read('vercel.json');
  assert.ok(!vercel.includes('server.arcgisonline.com'));
  assert.ok(!vercel.includes('tile.openstreetmap.org'));
  assert.match(vercel, /img-src 'self' data: blob:/);
});

// --- Proxy /api/tiles ---

function mockRes() {
  return {
    headers: {},
    statusCode: null,
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; },
    end() { return this; },
  };
}

async function chamar(query, fetchImpl, headers) {
  const { default: handler } = await import('../api/tiles.js');
  const original = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const res = mockRes();
    await handler({ method: 'GET', query, headers }, res);
    return res;
  } finally {
    globalThis.fetch = original;
  }
}

function respostaImagem(buffer, contentType) {
  return {
    ok: true,
    headers: { get: () => contentType },
    arrayBuffer: async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length),
  };
}

test('proxy recusa z/x/y fora do intervalo com 400, sem chamar upstream', async () => {
  let chamou = false;
  const fetchEspiao = async () => { chamou = true; throw new Error('não devia chamar'); };
  for (const query of [
    {},
    { z: '20', x: '0', y: '0' },
    { z: '14', x: '16384', y: '0' },
    { z: '14', x: '0', y: '-1' },
    { z: 'abc', x: '0', y: '0' },
    { z: '14.5', x: '0', y: '0' },
  ]) {
    const res = await chamar(query, fetchEspiao);
    assert.equal(res.statusCode, 400, JSON.stringify(query));
  }
  assert.equal(chamou, false);
});

test('proxy busca {z}/{x}/{y}.png no OSM com UA identificado e Referer, cache de 7 dias', async () => {
  let urlPedida = null;
  let headersPedidos = null;
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const res = await chamar({ z: '14', x: '5958', y: '9123' }, async (url, opts) => {
    urlPedida = url;
    headersPedidos = opts.headers;
    return respostaImagem(png, 'image/png');
  });
  assert.equal(urlPedida, 'https://tile.openstreetmap.org/14/5958/9123.png');
  assert.match(headersPedidos['User-Agent'], /^CadeMeuBau\/1\.0 \(\+https:\/\/cademeubau\.com\.br\)$/);
  assert.equal(headersPedidos.Referer, 'https://cademeubau.com.br/');
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Content-Type'], 'image/png');
  assert.match(res.headers['Cache-Control'], /max-age=604800/);
  assert.match(res.headers['Cache-Control'], /s-maxage=604800/);
  assert.ok(Buffer.isBuffer(res.body) && res.body.equals(png));
});

test('se o OSM bloquear (403), proxy cai para o Esri com cache curto', async () => {
  const urls = [];
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const res = await chamar({ z: '14', x: '5958', y: '9123' }, async (url) => {
    urls.push(url);
    if (url.includes('tile.openstreetmap.org')) return { ok: false, status: 403 };
    return respostaImagem(jpeg, 'image/jpeg');
  });
  assert.equal(urls.length, 2);
  assert.match(urls[1], /World_Street_Map\/MapServer\/tile\/14\/9123\/5958$/);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Content-Type'], 'image/jpeg');
  assert.match(res.headers['Cache-Control'], /s-maxage=3600/);
  assert.ok(Buffer.isBuffer(res.body) && res.body.equals(jpeg));
});

test('se o OSM devolver página de bloqueio (não-imagem), proxy cai para o Esri', async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const res = await chamar({ z: '14', x: '5958', y: '9123' }, async (url) => {
    if (url.includes('tile.openstreetmap.org')) {
      return respostaImagem(Buffer.from('<html>blocked</html>'), 'text/html');
    }
    return respostaImagem(jpeg, 'image/jpeg');
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Content-Type'], 'image/jpeg');
});

test('proxy devolve 502 limpo se OSM e Esri falharem', async () => {
  const res = await chamar({ z: '14', x: '5958', y: '9123' }, async () => ({ ok: false, status: 500 }));
  assert.equal(res.statusCode, 502);
});

test('proxy recusa hotlink: Referer/Origin de fora leva 403 sem chamar upstream', async () => {
  let chamou = false;
  const fetchEspiao = async () => { chamou = true; throw new Error('não devia chamar'); };
  for (const headers of [
    { referer: 'https://site-qualquer.com/pagina' },
    { origin: 'https://site-qualquer.com' },
    { referer: 'https://cademeubau.com.br.evil.com/' },
  ]) {
    const res = await chamar({ z: '14', x: '5958', y: '9123' }, fetchEspiao, headers);
    assert.equal(res.statusCode, 403, JSON.stringify(headers));
    assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);
  }
  assert.equal(chamou, false);
});

test('proxy aceita app, admin, localhost e ausência de Referer (APK/sandbox)', async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const fetchOk = async () => respostaImagem(png, 'image/png');
  for (const headers of [
    { referer: 'https://cademeubau.com.br/' },
    { referer: 'https://admin.cademeubau.com.br/' },
    { referer: 'https://cade-meu-bau-admin.vercel.app/' },
    { referer: 'https://cademeubau.vercel.app/' },
    { origin: 'http://localhost:5173' },
    { origin: 'null' },
    undefined,
  ]) {
    const res = await chamar({ z: '14', x: '5958', y: '9123' }, fetchOk, headers);
    assert.equal(res.statusCode, 200, JSON.stringify(headers));
    assert.equal(res.headers['X-Tile-Source'], 'osm');
  }
  // CORS ecoa só origem permitida, nunca '*'.
  const res = await chamar({ z: '14', x: '5958', y: '9123' }, fetchOk,
    { origin: 'https://admin.cademeubau.com.br' });
  assert.equal(res.headers['Access-Control-Allow-Origin'], 'https://admin.cademeubau.com.br');
});
