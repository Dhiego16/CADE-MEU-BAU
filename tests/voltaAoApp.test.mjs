import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decidirAtualizacaoNaVolta, FRESCOR_MS, COOLDOWN_SITPASS_MS } from '../utils/voltaAoApp.ts';

const agora = 1_000_000;
const base = {
  aba: 'search', bloqueado: false, ocupado: false,
  temBusca: true, temFavoritos: true, sitpassConectado: true,
  agora,
  atualizadoEm: { busca: agora - 60_000, favoritos: agora - 60_000, sitpass: agora - 60_000 },
  ultimoDisparoEm: null,
};

test('volta com busca velha atualiza a busca na hora', () => {
  assert.equal(decidirAtualizacaoNaVolta(base), 'busca');
  assert.equal(decidirAtualizacaoNaVolta({ ...base, atualizadoEm: { ...base.atualizadoEm, busca: null } }), 'busca');
});

test('dado fresco não refaz consulta', () => {
  const fresco = { ...base, atualizadoEm: { ...base.atualizadoEm, busca: agora - FRESCOR_MS + 1 } };
  assert.equal(decidirAtualizacaoNaVolta(fresco), null);
});

test('sem busca na tela não faz nada', () => {
  assert.equal(decidirAtualizacaoNaVolta({ ...base, temBusca: false }), null);
});

test('bloqueado (splash/tour/modal) ou ocupado não atualiza', () => {
  assert.equal(decidirAtualizacaoNaVolta({ ...base, bloqueado: true }), null);
  assert.equal(decidirAtualizacaoNaVolta({ ...base, ocupado: true }), null);
});

test('eventos duplicados da volta contam uma vez só', () => {
  assert.equal(decidirAtualizacaoNaVolta({ ...base, ultimoDisparoEm: agora - 500 }), null);
  assert.equal(decidirAtualizacaoNaVolta({ ...base, ultimoDisparoEm: agora - 5_000 }), 'busca');
});

test('favoritos atualizam na aba de favoritos', () => {
  assert.equal(decidirAtualizacaoNaVolta({ ...base, aba: 'favs' }), 'favoritos');
  assert.equal(decidirAtualizacaoNaVolta({ ...base, aba: 'favs', temFavoritos: false }), null);
});

test('SitPass respeita cooldown maior do portal', () => {
  const dentro = { ...base, aba: 'sitpass', atualizadoEm: { ...base.atualizadoEm, sitpass: agora - COOLDOWN_SITPASS_MS + 1 } };
  assert.equal(decidirAtualizacaoNaVolta(dentro), null);
  assert.equal(decidirAtualizacaoNaVolta({ ...base, aba: 'sitpass' }), 'sitpass');
  assert.equal(decidirAtualizacaoNaVolta({ ...base, aba: 'sitpass', sitpassConectado: false }), null);
});

test('outras abas não atualizam', () => {
  assert.equal(decidirAtualizacaoNaVolta({ ...base, aba: 'map' }), null);
  assert.equal(decidirAtualizacaoNaVolta({ ...base, aba: 'route' }), null);
});

test('App escuta a volta ao primeiro plano sem popup do navegador', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.match(app, /visibilitychange/);
  assert.match(app, /pageshow/);
  assert.match(app, /decidirAtualizacaoNaVolta/);
  assert.doesNotMatch(app, /window\.(alert|confirm)/);
});
