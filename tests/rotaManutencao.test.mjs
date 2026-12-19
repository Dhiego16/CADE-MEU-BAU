import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// A manutenção da aba Rota acabou: ela virou o planejador via Google Maps
// (cobertura completa em tests/rotaGoogleMaps.test.mjs).
test('aba Rota saiu da manutenção', () => {
  assert.doesNotMatch(read('components/tabs/RouteTab.tsx'), /Em manutenção\. Voltamos já\./);
  assert.doesNotMatch(read('public/landing.html'), /Planejador de rota[\s\S]*?Em manutenção/);
});
