import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('foto da conta vem pela própria origem, com fallback para a inicial', () => {
  const util = read('utils/avatar.ts');
  assert.match(util, /\/api\/foto\?u=/);
  assert.match(util, /\.googleusercontent\.com/);
  for (const f of ['components/AppHeader.tsx', 'components/CloudSyncCard.tsx']) {
    const s = read(f);
    assert.match(s, /fotoContaUrl\(/, f);
    assert.match(s, /onError=\{\(\) => setFotoFalhou\(true\)\}/, f);
    assert.ok(!s.includes('src={userPhoto}'), f);
    assert.ok(!s.includes('src={cloud.user.photo}'), f);
  }
});

test('CSP libera a foto do Google e a própria origem', () => {
  const vercel = read('vercel.json');
  assert.match(vercel, /img-src 'self' data: blob: https:\/\/\*\.googleusercontent\.com/);
});

// --- Proxy /api/foto ---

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
  const { default: handler } = await import('../api/foto.js');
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

test('proxy recusa host fora do Google com 400, sem buscar nada', async () => {
  let chamou = false;
  const fetchEspiao = async () => { chamou = true; throw new Error('não devia chamar'); };
  for (const u of [
    undefined,
    '',
    'não é url',
    'http://lh3.googleusercontent.com/a/foto=s96-c',
    'https://googleusercontent.com.evil.com/a/foto',
    'https://evilgoogleusercontent.com/a/foto',
    'https://exemplo.com/foto.jpg',
    'https://usuario:senha@lh3.googleusercontent.com/a/foto',
    'https://lh3.googleusercontent.com:8443/a/foto',
  ]) {
    const res = await chamar({ u }, fetchEspiao);
    assert.equal(res.statusCode, 400, String(u));
  }
  assert.equal(chamou, false);
});

test('proxy busca a foto no Google e repassa a imagem com cache', async () => {
  let urlPedida = null;
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const foto = 'https://lh3.googleusercontent.com/a/ACg8oc-exemplo=s96-c';
  const res = await chamar({ u: foto }, async (url) => {
    urlPedida = url;
    return {
      ok: true,
      headers: { get: (h) => (h === 'content-type' ? 'image/jpeg' : null) },
      arrayBuffer: async () => jpeg.buffer.slice(jpeg.byteOffset, jpeg.byteOffset + jpeg.byteLength),
    };
  });
  assert.equal(urlPedida, foto);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Content-Type'], 'image/jpeg');
  assert.match(res.headers['Cache-Control'], /s-maxage=604800/);
});

test('proxy responde 502 se o Google falhar ou não mandar imagem', async () => {
  const foto = 'https://lh3.googleusercontent.com/a/ACg8oc-exemplo=s96-c';
  const erro = await chamar({ u: foto }, async () => { throw new Error('rede'); });
  assert.equal(erro.statusCode, 502);
  const naoImagem = await chamar({ u: foto }, async () => ({
    ok: true,
    headers: { get: () => 'text/html' },
    arrayBuffer: async () => new ArrayBuffer(0),
  }));
  assert.equal(naoImagem.statusCode, 502);
});
