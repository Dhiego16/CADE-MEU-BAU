import test from 'node:test';
import assert from 'node:assert/strict';
import { makeUsoHandler } from '../api/uso.js';
import { dayId } from '../api/_uso.js';
import { fakeDb, fakeRes } from './helpers.mjs';

const call = (handler, method) => {
  const res = fakeRes();
  return handler({ method, query: {}, headers: {} }, res).then(() => res);
};

test('GET /api/uso retorna agregados dos últimos 30 dias com atualizadoEm', async () => {
  const db = fakeDb();
  const hoje = dayId();
  const ontem = dayId(Date.now() - 24 * 3600 * 1000);
  const antigo = dayId(Date.now() - 40 * 24 * 3600 * 1000);   // fora da janela de 30 dias
  await db.collection('eventos').doc(hoje).set({
    eventos: { search: 3, tab_view: 5, first_open: 1 },
    linhas: { '327': 2, '110': 1 }, pontos: { '31700': 3 },
    abas: { search: 4, map: 1 }, origens: { manual: 2, nearby: 1 },
    lotacao: { '2': 1 }, tipos: {}, horas: { '09': 8, '10': 1 },
    versoesApk: { '202612184': 4, antiga: 1 },
  });
  await db.collection('eventos').doc(ontem).set({
    eventos: { search: 2, app_installed: 1 },
    linhas: { '327': 1 }, pontos: { '31700': 1, '09005': 1 },
    abas: {}, origens: { manual: 2 }, lotacao: {}, tipos: {}, horas: { '09': 2 },
  });
  await db.collection('eventos').doc(antigo).set({ eventos: { search: 99 } });

  const res = await call(makeUsoHandler(async () => db), 'GET');
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(res.headers['Cache-Control'], 'public, s-maxage=10, stale-while-revalidate=30');
  assert.equal(res.body.dias, 30);
  assert.deepEqual(res.body.totais, { search: 5, tab_view: 5, first_open: 1, app_installed: 1 });
  assert.deepEqual(res.body.porDia[hoje], { search: 3, tab_view: 5, first_open: 1 });
  assert.equal(res.body.porDia[antigo], undefined);
  assert.deepEqual(res.body.porHora, { '09': 10, '10': 1 });
  assert.deepEqual(res.body.topLinhas, [{ nome: '327', total: 3 }, { nome: '110', total: 1 }]);
  assert.deepEqual(res.body.topPontos, [{ nome: '31700', total: 4 }, { nome: '09005', total: 1 }]);
  assert.deepEqual(res.body.abas, { search: 4, map: 1 });
  assert.deepEqual(res.body.origensDeBusca, { manual: 4, nearby: 1 });
  assert.deepEqual(res.body.lotacao, { '2': 1 });
  assert.deepEqual(res.body.versoesApk, { '202612184': 4, antiga: 1 });
  assert.ok(!Number.isNaN(Date.parse(res.body.atualizadoEm)), 'atualizadoEm é ISO válido');
});

test('GET /api/uso com coleção vazia retorna totais vazios', async () => {
  const res = await call(makeUsoHandler(async () => fakeDb()), 'GET');
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.totais, {});
  assert.deepEqual(res.body.porDia, {});
});

test('método não-GET em /api/uso retorna 405', async () => {
  const handler = makeUsoHandler(async () => fakeDb());
  for (const method of ['POST', 'DELETE', 'PUT']) {
    const res = await call(handler, method);
    assert.equal(res.statusCode, 405, method);
  }
});
