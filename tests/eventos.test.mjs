import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHandler, aggregate, dayId, hourId } from '../api/eventos.js';
import { fakeDb, fakeInc, fakeRes, newIp } from './helpers.mjs';

const post = (handler, body, ip = newIp()) => {
  const res = fakeRes();
  return handler({ method: 'POST', headers: { 'x-forwarded-for': ip }, body }, res).then(() => res);
};
const del = (handler, query = {}, headers = {}) => {
  const res = fakeRes();
  return handler({ method: 'DELETE', query, headers }, res).then(() => res);
};
const get = (handler, query = {}, headers = {}) => {
  const res = fakeRes();
  return handler({ method: 'GET', query, headers }, res).then(() => res);
};

test('aggregate soma eventos válidos e descarta o resto', () => {
  const { counts, valid } = aggregate([
    { e: 'search', p: { line: '110', stop: '9005', src: 'nearby' } },
    { e: 'search', p: { line: '110', stop: '09005', src: 'manual' } },
    { e: 'tab_view', p: { tab: 'map' } },
    { e: 'tab_view', p: { tab: 'route' } },
    { e: 'lotacao_report', p: { line: '020', stop: '31700', nivel: 3 } },
    { e: 'first_open' },
    { e: 'install_prompt_shown' },
    { e: 'install_accepted' },
    { e: 'app_installed' },
    { e: 'evento_inventado' },                                   // fora da lista
    { e: 'search', p: { line: '<script>', stop: 'abc', src: 'x' } }, // props inválidas: conta o evento, ignora as props
    null, 42,
  ]);
  assert.equal(valid, 10);
  assert.deepEqual(counts.eventos, { search: 3, tab_view: 2, lotacao_report: 1, first_open: 1, install_prompt_shown: 1, install_accepted: 1, app_installed: 1 });
  assert.deepEqual(counts.linhas, { '110': 2, '020': 1 });
  assert.deepEqual(counts.pontos, { '09005': 2, '31700': 1 }); // "9005" vira "09005"
  assert.deepEqual(counts.origens, { nearby: 1, manual: 1 });
  assert.deepEqual(counts.abas, { map: 1, route: 1 });
  assert.deepEqual(counts.lotacao, { '3': 1 });
});

test('aggregate limita o tamanho do lote', () => {
  const many = Array.from({ length: 100 }, () => ({ e: 'theme_toggle' }));
  assert.equal(aggregate(many).valid, 30);
});

test('dayId usa o horário de Brasília', () => {
  // 01:00 UTC ainda é o dia anterior em Brasília (UTC-3)
  assert.equal(dayId(Date.UTC(2026, 9, 29, 1, 0, 0)), '2026-10-28');
  assert.equal(dayId(Date.UTC(2026, 9, 29, 12, 0, 0)), '2026-10-29');
});

test('hourId usa o horário de Brasília', () => {
  // 01:00 UTC ainda é 22:00 do dia anterior em Brasília (UTC-3)
  assert.equal(hourId(Date.UTC(2026, 9, 29, 1, 0, 0)), '22');
  // 03:00 UTC é a virada do dia em Brasília
  assert.equal(hourId(Date.UTC(2026, 9, 29, 3, 0, 0)), '00');
  assert.equal(hourId(Date.UTC(2026, 9, 29, 12, 0, 0)), '09');
});

test('aggregate soma as horas dos eventos válidos', () => {
  const { counts, valid } = aggregate([
    { e: 'search' },
    { e: 'tab_view', p: { tab: 'map' } },
    { e: 'evento_inventado' }, // inválido: não conta na hora
    null,
  ], Date.UTC(2026, 9, 29, 1, 0, 0)); // 22:00 em Brasília
  assert.equal(valid, 2);
  assert.deepEqual(counts.horas, { '22': 2 });
  const virada = aggregate([{ e: 'first_open' }], Date.UTC(2026, 9, 29, 3, 0, 0));
  assert.deepEqual(virada.counts.horas, { '00': 1 });
});

test('POST grava contagens somadas no documento do dia', async () => {
  const db = fakeDb();
  const h = makeHandler(async () => db, async () => fakeInc);
  const ev = [{ e: 'search', p: { line: '110', stop: '09005', src: 'history' } }, { e: 'theme_toggle' }];
  assert.equal((await post(h, { ev })).statusCode, 200);
  assert.equal((await post(h, { ev })).statusCode, 200);
  const doc = db.store.get(`eventos/${dayId()}`);
  assert.equal(doc.eventos.search, 2);
  assert.equal(doc.eventos.theme_toggle, 2);
  assert.equal(doc.linhas['110'], 2);
  assert.equal(doc.pontos['09005'], 2);
});

test('aggregate conta instalação confirmada e versões do APK', () => {
  const { counts, valid } = aggregate([
    { e: 'apk_download_click' },
    { e: 'apk_first_open', p: { apk: '202612184' } },
    { e: 'tab_view', p: { tab: 'search', apk: '202612184' } },
    { e: 'tab_view', p: { tab: 'map', apk: 'antiga' } },
    { e: 'tab_view', p: { tab: 'favs', apk: 'lixo;drop' } },
    { e: 'search', p: { line: '328', apk: '202612184' } },
  ]);
  assert.equal(valid, 6);
  assert.equal(counts.eventos.apk_download_click, 1);
  assert.equal(counts.eventos.apk_first_open, 1);
  assert.deepEqual(counts.versoesApk, { '202612184': 2, antiga: 1 });
});

test('POST sem evento válido dá 400', async () => {
  const h = makeHandler(async () => fakeDb(), async () => fakeInc);
  assert.equal((await post(h, { ev: [{ e: 'x' }] })).statusCode, 400);
  assert.equal((await post(h, 'não é json')).statusCode, 400);
});

test('aggregate conta nao_passou_report por linha e ponto', () => {
  const { counts, valid } = aggregate([
    { e: 'nao_passou_report', p: { line: '328', stop: '31700' } },
    { e: 'nao_passou_report', p: { line: '328', stop: '31700' } },
    { e: 'nao_passou_report', p: { line: '283', stop: '31700' } },
  ]);
  assert.equal(valid, 3);
  assert.deepEqual(counts.eventos, { nao_passou_report: 3 });
  assert.deepEqual(counts.linhas, { '328': 2, '283': 1 });
  assert.deepEqual(counts.pontos, { '31700': 3 });
});

test('GET exige a chave e devolve totais e rankings', async () => {
  process.env.EVENTOS_KEY = 'segredo-bem-longo';
  const db = fakeDb();
  const h = makeHandler(async () => db, async () => fakeInc);
  await post(h, { ev: [
    { e: 'search', p: { line: '110', stop: '09005' } },
    { e: 'search', p: { line: '110', stop: '09005' } },
    { e: 'search', p: { line: '020', stop: '31700' } },
  ] });

  assert.equal((await get(h, {})).statusCode, 401);
  assert.equal((await get(h, { key: 'errada' })).statusCode, 401);

  const ok = await get(h, { key: 'segredo-bem-longo', dias: '3' });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.body.totais.search, 3);
  assert.deepEqual(ok.body.topLinhas[0], { nome: '110', total: 2 });
  assert.deepEqual(ok.body.topPontos[0], { nome: '09005', total: 2 });
  assert.deepEqual(ok.body.porHora, { [hourId()]: 3 }); // os 3 eventos, na hora atual de Brasília

  const viaHeader = await get(h, {}, { 'x-eventos-key': 'segredo-bem-longo' });
  assert.equal(viaHeader.statusCode, 200);

  delete process.env.EVENTOS_KEY;
  assert.equal((await get(h, { key: 'qualquer' })).statusCode, 503);
});

test('DELETE sem a chave dá 401 e não apaga nada', async () => {
  process.env.EVENTOS_KEY = 'segredo-bem-longo';
  const db = fakeDb();
  const h = makeHandler(async () => db, async () => fakeInc);
  await post(h, { ev: [{ e: 'search', p: { line: '110', stop: '09005' } }] });
  db.store.set('eventos/2026-12-10', { eventos: { search: 5 } });

  assert.equal((await del(h, {})).statusCode, 401);
  assert.equal((await del(h, { key: 'errada' })).statusCode, 401);
  assert.equal(db.store.size, 2); // nada foi apagado

  delete process.env.EVENTOS_KEY;
  assert.equal((await del(h, { key: 'qualquer' })).statusCode, 503);
  assert.equal(db.store.size, 2);
});

test('DELETE com a chave apaga só os registros de uso e devolve a contagem', async () => {
  process.env.EVENTOS_KEY = 'segredo-bem-longo';
  const db = fakeDb();
  const h = makeHandler(async () => db, async () => fakeInc);
  await post(h, { ev: [{ e: 'search', p: { line: '110', stop: '09005' } }] });
  db.store.set('eventos/2026-12-10', { eventos: { search: 5 } });
  db.store.set('eventos/2026-12-11', { eventos: { search: 7 } });
  // Coleções operacionais não são registros de uso: ficam intactas.
  db.store.set('lotacao/2026-12-11', { nivel: 2 });
  db.store.set('nao_passou/2026-12-11', { total: 1 });

  const ok = await del(h, { key: 'segredo-bem-longo' });
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(ok.body, { ok: true, apagados: 3 });
  assert.deepEqual([...db.store.keys()].sort(), ['lotacao/2026-12-11', 'nao_passou/2026-12-11']);

  // De novo, já zerado: apaga zero e continua ok (via header também).
  const deNovo = await del(h, {}, { 'x-eventos-key': 'segredo-bem-longo' });
  assert.equal(deNovo.statusCode, 200);
  assert.deepEqual(deNovo.body, { ok: true, apagados: 0 });

  delete process.env.EVENTOS_KEY;
});

test('DELETE com dia apaga só o documento daquele dia', async () => {
  process.env.EVENTOS_KEY = 'segredo-bem-longo';
  const db = fakeDb();
  const h = makeHandler(async () => db, async () => fakeInc);
  db.store.set('eventos/2026-12-17', { eventos: { search: 1 } });
  db.store.set('eventos/2026-12-18', { eventos: { search: 1 } });

  assert.equal((await del(h, { dia: '2026-12-18' })).statusCode, 401); // sem chave não apaga
  assert.equal(db.store.size, 2);

  const ok = await del(h, { key: 'segredo-bem-longo', dia: '2026-12-18' });
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(ok.body, { ok: true, dia: '2026-12-18', apagados: 1 });
  assert.deepEqual([...db.store.keys()], ['eventos/2026-12-17']); // o outro dia fica

  // Dia que não existe: ok, zero apagados. Dia malformado: 400, nada apaga.
  assert.deepEqual((await del(h, { key: 'segredo-bem-longo', dia: '2026-12-18' })).body,
    { ok: true, dia: '2026-12-18', apagados: 0 });
  assert.equal((await del(h, { key: 'segredo-bem-longo', dia: '18/12/2026' })).statusCode, 400);
  assert.equal(db.store.size, 1);

  delete process.env.EVENTOS_KEY;
});
