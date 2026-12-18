import test from 'node:test';
import assert from 'node:assert/strict';
import { origemPermitida, chaveRelatoValida, hashIp, consumirCotaDiaria, TETO_GRAVACOES_DIA, diaId } from '../api/_antiAbuso.js';
import { makeHandler } from '../api/lotacao.js';
import { fakeDb, fakeRes, newIp } from './helpers.mjs';

test('origem explícita de fora é recusada; ausente/null/app passa', () => {
  assert.equal(origemPermitida({ headers: {} }), true);
  assert.equal(origemPermitida({ headers: { origin: 'null' } }), true);
  assert.equal(origemPermitida({ headers: { origin: 'https://cademeubau.com.br' } }), true);
  assert.equal(origemPermitida({ headers: { origin: 'https://evil.example.com' } }), false);
  assert.equal(origemPermitida({ headers: { referer: 'https://evil.example.com/x' } }), false);
});

test('chave de relato só no formato real ponto 5 dígitos + linha curta', () => {
  assert.equal(chaveRelatoValida('31700::327'), true);
  assert.equal(chaveRelatoValida('31800::989'), true); // ponto fora da base é legítimo
  assert.equal(chaveRelatoValida('123::327'), false);
  assert.equal(chaveRelatoValida('317000::327'), false);
  assert.equal(chaveRelatoValida('31700::linha-muito-longa'), false);
  assert.equal(chaveRelatoValida('31700::'), false);
});

test('trocar o id do aparelho não burla o dedup a partir do mesmo IP', async () => {
  const db = fakeDb();
  const h = makeHandler(async () => db);
  const ip = newIp();
  const post = (c) => {
    const res = fakeRes();
    return h({ method: 'POST', headers: { 'x-forwarded-for': ip }, body: { k: '31700::327', n: 3, b: 'fora', c } }, res).then(() => res);
  };
  assert.equal((await post('aparelho-aaaa')).body.ok, true);
  const dup = await post('aparelho-bbbb'); // id novo, mesmo IP
  assert.equal(dup.body.ok, false);
  assert.equal(dup.body.motivo, 'duplicada');
  const items = db.store.get('lotacao/31700_327').items;
  assert.equal(items.length, 1);
  assert.equal(items[0].h, hashIp(ip)); // só hash, nunca o IP
});

test('origem de fora leva 403 na gravação', async () => {
  const h = makeHandler(async () => fakeDb());
  const res = fakeRes();
  await h({ method: 'POST', headers: { origin: 'https://evil.example.com', 'x-forwarded-for': newIp() }, body: { k: '31700::327', n: 3, b: 'fora', c: 'aparelho-aaaa' } }, res);
  assert.equal(res.statusCode, 403);
});

test('teto diário de gravações barra depois do limite', async () => {
  const db = fakeDb();
  const now = Date.now();
  db.store.set(`limites/gravacoes-${diaId(now)}`, { total: TETO_GRAVACOES_DIA });
  let escreveu = false;
  const tx = { get: async (r) => ({ exists: db.store.has(r.path), data: () => db.store.get(r.path) }), set: () => { escreveu = true; } };
  assert.equal(await consumirCotaDiaria(tx, db, now), false);
  assert.equal(escreveu, false);
});
