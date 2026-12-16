import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('tiles vêm do Esri (OSM direto e CARTO falharam nos domínios do app) com crédito', () => {
  const util = read('utils/mapTiles.ts');
  assert.match(util, /server\.arcgisonline\.com/);
  assert.match(util, /Tiles © Esri/);
  assert.ok(!util.includes('cartocdn'));
});

test('nenhum mapa usa tile.openstreetmap.org direto e todos usam a constante', () => {
  for (const f of ['hooks/useMapLogic.ts','components/tabs/MapTab.tsx','components/TripModeOverlay.tsx','components/RouteMap.tsx','components/MiniMap.tsx']) {
    const s = read(f);
    assert.ok(!s.includes('tile.openstreetmap.org'), f);
    assert.match(s, /L\.tileLayer\(MAP_TILE_URL, MAP_TILE_OPTIONS\)/, f);
  }
});

test('CSP libera o servidor de tiles', () => {
  assert.match(read('vercel.json'), /img-src[^"]*https:\/\/server\.arcgisonline\.com/);
});
