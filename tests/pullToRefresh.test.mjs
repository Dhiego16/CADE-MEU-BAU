import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  PULL_HOLD,
  PULL_MAX,
  PULL_THRESHOLD,
  pullOffset,
  pullProgress,
  pullReady,
} from '../utils/pullToRefresh.ts';

test('puxar para atualizar: conteúdo acompanha o dedo com resistência', () => {
  assert.equal(pullOffset(0), 0);
  assert.equal(pullOffset(-30), 0);
  assert.equal(pullOffset(Number.NaN), 0);
  assert.ok(pullOffset(50) > 0 && pullOffset(50) < 50);
  assert.ok(pullOffset(100) > pullOffset(50));
});

test('puxar para atualizar: tem teto por mais que puxe', () => {
  assert.equal(pullOffset(10000), PULL_MAX);
});

test('puxar para atualizar: só arma depois do limite', () => {
  assert.equal(pullReady(PULL_THRESHOLD - 1), false);
  assert.equal(pullReady(PULL_THRESHOLD), true);
  // Um puxão curto de dedo não arma; um puxão decidido, sim.
  assert.equal(pullReady(pullOffset(60)), false);
  assert.equal(pullReady(pullOffset(140)), true);
});

test('puxar para atualizar: progresso do indicador vai de 0 a 1', () => {
  assert.equal(pullProgress(0), 0);
  assert.equal(pullProgress(PULL_THRESHOLD / 2), 0.5);
  assert.equal(pullProgress(PULL_MAX), 1);
});

test('puxar para atualizar: segura abaixo do limite enquanto atualiza', () => {
  assert.ok(PULL_HOLD > 0 && PULL_HOLD < PULL_THRESHOLD);
});

test('puxar para atualizar: indicador visível abaixo do cabeçalho e conteúdo desce', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  // Indicador fixo abaixo do cabeçalho (antes ficava escondido atrás dele).
  assert.match(app, /Pull-to-refresh indicator/);
  assert.match(app, /safe-area-inset-top, 0px\) \+ 76px/);
  assert.match(app, /Solte para atualizar/);
  assert.match(app, /Atualizando/);
  // O conteúdo acompanha o dedo e volta com transição suave.
  assert.match(app, /translateY\(\$\{pullOffset\}px\)/);
  assert.match(app, /pullDragging \? 'none' : 'transform 0\.35s/);
  // Atualiza a aba ativa, inclusive o saldo do SitPass.
  assert.match(app, /sitpass\.atualizarFavorito\(\)/);
});

test('puxar para atualizar: gesto ignora mapa, campos e diálogos', () => {
  const hook = readFileSync(new URL('../hooks/usePullToRefresh.ts', import.meta.url), 'utf8');
  assert.match(hook, /leaflet-container/);
  assert.match(hook, /role="dialog"/);
  assert.match(hook, /scrollTop > 0/);
  assert.match(hook, /preventDefault\(\)/);
});
