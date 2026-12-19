import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('navegação é network-first com revalidação e atualiza a cópia offline', () => {
  const sw = read('public/service-worker.js');
  assert.match(sw, /fetch\(event\.request, isNavigate \? \{ cache: 'no-cache' \}/);
  assert.match(sw, /c\.put\('\/index\.html', resClone\)/);
  assert.match(sw, /pathname !== '\/sobre'/);
});

test('precache ignora o cache HTTP e a ativação limpa caches antigos', () => {
  const sw = read('public/service-worker.js');
  assert.match(sw, /new Request\(url, \{ cache: 'reload' \}\)/);
  assert.match(sw, /caches\.delete\(n\)/);
  assert.match(sw, /self\.skipWaiting\(\)/);
  assert.match(sw, /self\.clients\.claim\(\)/);
});

test('assets de outra origem (tiles) não passam pelo cache do SW', () => {
  const sw = read('public/service-worker.js');
  assert.match(sw, /isAsset && new URL\(url\)\.origin === self\.location\.origin/);
});

test('registro do SW sempre busca a versão nova do script', () => {
  assert.match(read('index.html'), /register\('\/service-worker\.js', \{ updateViaCache: 'none' \}\)/);
});

test('tiles /api/tiles não são interceptados: cache HTTP de 7 dias do proxy age', () => {
  const sw = read('public/service-worker.js');
  assert.match(sw, /pathname === '\/api\/tiles'\) return;/);
  assert.match(sw, /CACHE_VERSION = 'v\d+'/);
  // A exclusão vem antes do tratamento de API com no-store.
  assert.ok(sw.indexOf("pathname === '/api/tiles'") < sw.indexOf('isApiRequest(url)'));
});
