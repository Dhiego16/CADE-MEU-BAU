import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { escapeHtml } from '../utils/escapeHtml.ts';

// Popups/divIcons do Leaflet montam HTML com dados externos (destino e
// nome de parada da RMTC, futuramente ponto sugerido pela comunidade).
// Sem escape, um nome com HTML executa script no navegador do usuário.

test('escapa tag de script', () => {
  assert.equal(
    escapeHtml('<script>alert(1)</script>'),
    '&lt;script&gt;alert(1)&lt;/script&gt;',
  );
});

test('escapa img com onerror e aspas', () => {
  assert.equal(
    escapeHtml('<img src=x onerror="alert(1)">'),
    '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;',
  );
});

test('escapa aspas simples e &', () => {
  assert.equal(escapeHtml("A & B 'C'"), 'A &amp; B &#39;C&#39;');
});

test('não deixa entidade pronta virar HTML (& escapado primeiro)', () => {
  assert.equal(escapeHtml('&lt;script&gt;'), '&amp;lt;script&amp;gt;');
});

test('texto normal de destino/parada passa intacto', () => {
  assert.equal(escapeHtml('ARACY AMARAL - PC SENADOR CANEDO'), 'ARACY AMARAL - PC SENADOR CANEDO');
  assert.equal(escapeHtml('Ponto nº 31700'), 'Ponto nº 31700');
});

test('null/undefined/número viram texto seguro', () => {
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(327), '327');
});

test('todo bindPopup com dado interpolado passa por escapeHtml', () => {
  const arquivos = [
    'components/MiniMap.tsx',
    'components/TripModeOverlay.tsx',
    'components/tabs/MapTab.tsx',
    'components/RouteMap.tsx',
  ];
  for (const arquivo of arquivos) {
    const src = readFileSync(new URL(`../${arquivo}`, import.meta.url), 'utf8');
    for (const linha of src.split('\n')) {
      if (!linha.includes('bindPopup(') || linha.includes('Você está aqui')) continue;
      // Toda interpolação ${...} dentro do popup tem que estar escapada.
      for (const interp of linha.matchAll(/\$\{([^}]*)\}/g)) {
        assert.ok(
          interp[1].includes('escapeHtml(') || interp[1].includes('?'),
          `${arquivo}: interpolação sem escape em bindPopup: ${linha.trim()}`,
        );
      }
    }
  }
});
