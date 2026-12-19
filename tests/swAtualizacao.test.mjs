import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Atualização tem que pegar ao fechar e reabrir (APK/PWA): SW novo
// assume na hora, a tela recarrega na troca e documento restaurado da
// memória não fica preso na versão velha.

const sw = readFileSync(new URL('../public/service-worker.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

test('SW assume na hora: skipWaiting + clients.claim', () => {
  assert.match(sw, /skipWaiting\(\)/);
  assert.match(sw, /clients\.claim\(\)/);
});

test('navegação é network-first (index novo a cada abertura)', () => {
  assert.match(sw, /isNavigate \? \{ cache: 'no-cache' \}/);
});

test('tiles não são interceptados (cache HTTP de 7 dias intacto)', () => {
  assert.match(sw, /pathname === '\/api\/tiles'\) return/);
});

test('registro força checagem de atualização ao abrir e ao voltar', () => {
  assert.match(html, /updateViaCache: 'none'/);
  assert.match(html, /reg\.update\(\)/);
  assert.match(html, /visibilitychange/);
});

test('troca de SW recarrega a tela uma vez (só se já havia controlador)', () => {
  assert.match(html, /controllerchange/);
  assert.match(html, /tinhaControlador/);
  assert.match(html, /recarregouPorSW/);
});

test('documento restaurado da memória recarrega (pageshow persisted)', () => {
  assert.match(html, /pageshow/);
  assert.match(html, /e\.persisted/);
});

test('vercel: SW e index sem cache HTTP preso', () => {
  const fontes = vercel.headers.map(h => h.source);
  assert.ok(fontes.includes('/service-worker.js'));
  assert.ok(fontes.includes('/index.html'));
});
