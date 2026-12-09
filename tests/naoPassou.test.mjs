import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHandler, resumoHoje, topLinhasHoje } from '../api/nao-passou.js';
import { naoPassouLabel } from '../utils/naoPassouStore.ts';
import { fakeDb, fakeRes, newIp } from './helpers.mjs';

const post = (handler, body, ip = newIp()) => {
  const res = fakeRes();
  return handler({ method: 'POST', headers: { 'x-forwarded-for': ip }, body }, res).then(() => res);
};
const get = (handler, query) => {
  const res = fakeRes();
  return handler({ method: 'GET', query, headers: {} }, res).then(() => res);
};
const valid = (over = {}) => ({ k: '09005::110', c: 'aparelho-0001', ...over });

// --- resumoHoje: só conta relatos de hoje (Brasília) ---

test('resumoHoje: conta só os relatos do dia, por aparelhos diferentes', () => {
  const now = Date.UTC(2026, 11, 8, 15, 0, 0); // 12:00 em Brasília
  const items = [
    { t: now - 60_000, c: 'a' },
    { t: now - 120_000, c: 'a' }, // mesmo aparelho, conta no n mas não no d
    { t: now - 180_000, c: 'b' },
    { t: now - 26 * 3600_000, c: 'c' }, // ontem em Brasília: fora
  ];
  assert.deepEqual(resumoHoje(items, now), { n: 3, d: 2 });
  assert.deepEqual(resumoHoje([], now), { n: 0, d: 0 });
});

// --- topLinhasHoje: painel do dia ---

test('topLinhasHoje: ordena por relatos e exige 2 relatos de 2 aparelhos', () => {
  const now = Date.UTC(2026, 11, 8, 15, 0, 0);
  const docs = [
    { key: '31700::328', items: [{ t: now, c: 'a' }, { t: now, c: 'b' }, { t: now, c: 'c' }] },
    { key: '09005::328', items: [{ t: now, c: 'd' }, { t: now, c: 'e' }] }, // mesma linha, outro ponto
    { key: '31700::283', items: [{ t: now, c: 'a' }] }, // 1 relato só: fora
    { key: '31700::110', items: [{ t: now, c: 'a' }, { t: now, c: 'a' }] }, // 2 relatos, 1 aparelho: fora
    { key: '31700::020', items: [{ t: now - 26 * 3600_000, c: 'a' }, { t: now - 26 * 3600_000, c: 'b' }] }, // ontem: fora
  ];
  assert.deepEqual(topLinhasHoje(docs, now), [
    { linha: '328', relatos: 5, aparelhos: 5, pontos: 2 },
  ]);
});

test('topLinhasHoje: limita a 10 linhas', () => {
  const now = Date.UTC(2026, 11, 8, 15, 0, 0);
  const docs = Array.from({ length: 12 }, (_, i) => ({
    key: `31700::${100 + i}`,
    items: [{ t: now, c: 'a' }, { t: now, c: 'b' }],
  }));
  assert.equal(topLinhasHoje(docs, now).length, 10);
});

// --- Handler: POST ---

test('rejeita chave e id inválidos', async () => {
  const h = makeHandler(async () => fakeDb());
  assert.equal((await post(h, valid({ k: 'abc' }))).statusCode, 400);
  assert.equal((await post(h, valid({ c: '!!' }))).statusCode, 400);
  assert.equal((await post(h, {})).statusCode, 400);
});

test('grava um relato e ignora repetição do mesmo aparelho em menos de 20 min', async () => {
  const db = fakeDb();
  const h = makeHandler(async () => db);
  assert.equal((await post(h, valid())).body.ok, true);
  const dup = await post(h, valid());
  assert.equal(dup.body.ok, false);
  assert.equal(dup.body.motivo, 'duplicada');
  assert.equal(db.store.get('nao_passou/09005_110').items.length, 1);
});

// --- Handler: GET por chave ---

test('GET devolve os relatos de hoje das chaves pedidas', async () => {
  const db = fakeDb();
  const h = makeHandler(async () => db);
  await post(h, valid({ c: 'aaaaaaaaaaaa-1' }));
  await post(h, valid({ c: 'bbbbbbbbbbbb-2' }));
  const res = await get(h, { keys: '09005::110,99999::020' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data['09005::110'], { n: 2, d: 2 });
  assert.deepEqual(res.body.data['99999::020'], { n: 0, d: 0 });
  assert.equal((await get(h, { keys: 'lixo' })).statusCode, 400);
});

// --- Handler: GET ?hoje=1 ---

test('GET hoje=1 devolve as linhas com problema hoje', async () => {
  const db = fakeDb();
  const h = makeHandler(async () => db);
  await post(h, valid({ k: '31700::328', c: 'aaaaaaaaaaaa-1' }));
  await post(h, valid({ k: '31700::328', c: 'bbbbbbbbbbbb-2' }));
  await post(h, valid({ k: '09005::328', c: 'cccccccccccc-3' }));
  await post(h, valid({ k: '31700::283', c: 'dddddddddddd-4' })); // 1 relato só: fora do painel
  const res = await get(h, { hoje: '1' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.linhas, [
    { linha: '328', relatos: 3, aparelhos: 3, pontos: 2 },
  ]);
});

test('GET hoje=1 sem relatos devolve lista vazia', async () => {
  const h = makeHandler(async () => fakeDb());
  const res = await get(h, { hoje: '1' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.linhas, []);
});

test('limita relatos por IP', async () => {
  const h = makeHandler(async () => fakeDb());
  const ip = newIp();
  let last;
  for (let i = 0; i < 45; i++) last = await post(h, valid({ c: `${String(i).padStart(12, '0')}-x` }), ip);
  assert.equal(last.statusCode, 429);
});

test('503 se o Firebase estiver fora', async () => {
  const h = makeHandler(async () => { throw new Error('sem credencial'); });
  assert.equal((await post(h, valid())).statusCode, 503);
});

// --- Store: quando mostrar a contagem no card ---

test('naoPassouLabel: só mostra com 2+ relatos de 2+ aparelhos', () => {
  assert.equal(naoPassouLabel(null), null);
  assert.equal(naoPassouLabel({ n: 0, d: 0 }), null);
  assert.equal(naoPassouLabel({ n: 1, d: 1 }), null);
  assert.equal(naoPassouLabel({ n: 2, d: 1 }), null);
  assert.deepEqual(naoPassouLabel({ n: 2, d: 2 }), { reports: 2, devices: 2 });
  assert.deepEqual(naoPassouLabel({ n: 5, d: 3 }), { reports: 5, devices: 3 });
});
