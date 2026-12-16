import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('tiles vêm pela própria origem (/api/tiles) com crédito Esri', () => {
  const util = read('utils/mapTiles.ts');
  assert.match(util, /'\/api\/tiles\?z=\{z\}&x=\{x\}&y=\{y\}'/);
  assert.match(util, /Tiles © Esri/);
  assert.ok(!util.includes('cartocdn'));
  assert.ok(!util.includes('server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}'));
});

test('nenhum mapa usa tile.openstreetmap.org direto e todos usam a constante', () => {
  for (const f of ['hooks/useMapLogic.ts','components/tabs/MapTab.tsx','components/TripModeOverlay.tsx','components/RouteMap.tsx','components/MiniMap.tsx']) {
    const s = read(f);
    assert.ok(!s.includes('tile.openstreetmap.org'), f);
    assert.match(s, /L\.tileLayer\(MAP_TILE_URL, MAP_TILE_OPTIONS\)/, f);
  }
});

test('CSP não precisa mais liberar servidor de tiles de terceiro', () => {
  const vercel = read('vercel.json');
  assert.ok(!vercel.includes('server.arcgisonline.com'));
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

async function chamar(query, fetchImpl) {
  const { default: handler } = await import('../api/tiles.js');
  const original = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const res = mockRes();
    await handler({ method: 'GET', query }, res);
    return res;
  } finally {
    globalThis.fetch = original;
  }
}

test('proxy recusa z/x/y fora do intervalo com 400, sem chamar a Esri', async () => {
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

test('proxy busca tile/{z}/{y}/{x} na Esri e repassa imagem com cache longo', async () => {
  let urlPedida = null;
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const res = await chamar({ z: '14', x: '5958', y: '9123' }, async (url) => {
    urlPedida = url;
    return {
      ok: true,
      headers: { get: () => 'image/jpeg' },
      arrayBuffer: async () => jpeg.buffer.slice(jpeg.byteOffset, jpeg.byteOffset + jpeg.length),
    };
  });
  assert.match(urlPedida, /World_Street_Map\/MapServer\/tile\/14\/9123\/5958$/);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Content-Type'], 'image/jpeg');
  assert.match(res.headers['Cache-Control'], /s-maxage=604800/);
  assert.ok(Buffer.isBuffer(res.body) && res.body.equals(jpeg));
});

test('proxy devolve 502 limpo se a Esri falhar', async () => {
  const res = await chamar({ z: '14', x: '5958', y: '9123' }, async () => ({ ok: false, status: 500 }));
  assert.equal(res.statusCode, 502);
});
