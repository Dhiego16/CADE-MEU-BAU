import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  criarControleSkeletonMapa,
  MAP_SKELETON_FADE_MS,
  MAP_SKELETON_MAX_ERROS,
  MAP_SKELETON_TIMEOUT_MS,
} from '../utils/mapSkeleton.ts';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// Relógio falso: agenda callbacks e dispara na ordem do vencimento.
function relogioFalso() {
  let agora = 0;
  let seq = 0;
  const timers = new Map();
  return {
    agendar: (fn, ms) => { const id = ++seq; timers.set(id, { fn, vence: agora + ms }); return id; },
    cancelar: (id) => timers.delete(id),
    avancar: (ms) => {
      agora += ms;
      for (;;) {
        const vencidos = [...timers.entries()]
          .filter(([, t]) => t.vence <= agora)
          .sort((a, b) => a[1].vence - b[1].vence);
        if (!vencidos.length) break;
        for (const [id, t] of vencidos) { timers.delete(id); t.fn(); }
      }
    },
    pendentes: () => timers.size,
  };
}

function controle() {
  const relogio = relogioFalso();
  const estados = [];
  const c = criarControleSkeletonMapa({
    aoMudar: (e) => estados.push(e),
    agendar: relogio.agendar,
    cancelar: relogio.cancelar,
  });
  return { c, relogio, estados };
}

test('skeleton some com fade quando o primeiro tile carrega', () => {
  const { c, relogio, estados } = controle();
  assert.equal(c.estado(), 'visivel');
  c.tileCarregado();
  assert.equal(c.estado(), 'sumindo');
  relogio.avancar(MAP_SKELETON_FADE_MS);
  assert.equal(c.estado(), 'oculto');
  assert.deepEqual(estados, ['sumindo', 'oculto']);
});

test('skeleton some no load completo e não volta em pan/zoom', () => {
  const { c, relogio, estados } = controle();
  c.tilesCarregados();
  relogio.avancar(MAP_SKELETON_FADE_MS);
  assert.equal(c.estado(), 'oculto');
  // Tiles novos (pan/zoom) não reexibem nem geram novas mudanças.
  c.tileCarregado();
  c.tilesCarregados();
  c.erroTile();
  relogio.avancar(MAP_SKELETON_TIMEOUT_MS * 2);
  assert.equal(c.estado(), 'oculto');
  assert.deepEqual(estados, ['sumindo', 'oculto']);
});

test('sem nenhum tile, o timeout de segurança tira o skeleton da frente', () => {
  const { c, relogio } = controle();
  relogio.avancar(MAP_SKELETON_TIMEOUT_MS - 1);
  assert.equal(c.estado(), 'visivel');
  relogio.avancar(1);
  assert.equal(c.estado(), 'sumindo');
  relogio.avancar(MAP_SKELETON_FADE_MS);
  assert.equal(c.estado(), 'oculto');
});

test('erros repetidos de tile sem sucesso escondem o skeleton', () => {
  const { c, relogio } = controle();
  for (let i = 0; i < MAP_SKELETON_MAX_ERROS - 1; i++) c.erroTile();
  assert.equal(c.estado(), 'visivel');
  c.erroTile();
  assert.equal(c.estado(), 'sumindo');
  relogio.avancar(MAP_SKELETON_FADE_MS);
  assert.equal(c.estado(), 'oculto');
});

test('dispose cancela timers e não avisa mais ninguém', () => {
  const { c, relogio, estados } = controle();
  c.dispose();
  relogio.avancar(MAP_SKELETON_TIMEOUT_MS * 2);
  c.tileCarregado();
  assert.deepEqual(estados, []);
  assert.equal(relogio.pendentes(), 0);
});

test('todos os mapas usam o skeleton compartilhado ligado aos tiles', () => {
  for (const f of [
    'components/tabs/MapTab.tsx',
    'components/MiniMap.tsx',
    'components/RouteMap.tsx',
    'components/TripModeOverlay.tsx',
  ]) {
    const s = read(f);
    assert.match(s, /useMapSkeleton\(/, f);
    assert.match(s, /ligarTiles\(camadaTiles\)/, f);
    assert.match(s, /<MapSkeleton estado=\{estadoSkeleton\}/, f);
  }
  const comp = read('components/MapSkeleton.tsx');
  assert.match(comp, /pointer-events-none/);
  assert.match(comp, /tileload:/);
  assert.match(comp, /tileerror:/);
});
