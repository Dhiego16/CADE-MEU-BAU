import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('aba Rota está em manutenção, sem o planejador', () => {
  const tab = read('components/tabs/RouteTab.tsx');
  assert.match(tab, /Em manutenção\. Voltamos já\./);
  assert.doesNotMatch(tab, /useRoutePlanner|RouteMap|StopSearchAutocomplete/);
  assert.ok(existsSync(new URL('../public/rota.svg', import.meta.url)));
});

test('/sobre e tour não prometem o planejador em manutenção', () => {
  const landing = read('public/landing.html');
  assert.doesNotMatch(landing, /monta a rota com até uma baldeação/);
  assert.match(landing, /Planejador de rota[\s\S]*?Em manutenção\. Voltamos já\./);
  const tour = read('components/GuidedTour.tsx');
  assert.doesNotMatch(tour, /monta o trajeto com até uma baldeação/);
});

test('Modo Viagem continua usando o planejador por baixo', () => {
  const trip = read('components/TripModeOverlay.tsx');
  assert.match(trip, /from '..\/utils\/planejador'/);
});
