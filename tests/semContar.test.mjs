import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Interruptor "Não contar minhas visitas" (painel Minha conta): liga/desliga
// persiste na mesma chave do ?semcontar=1, sem duplicar a chave.

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { isOptedOut, setOptOut } = await import('../utils/analytics.ts');

test('começa contando (sem opt-out)', () => {
  store.clear();
  assert.equal(isOptedOut(), false);
});

test('ligar o interruptor persiste o opt-out', () => {
  store.clear();
  setOptOut(true);
  assert.equal(isOptedOut(), true);
  assert.equal(store.get('cade_meu_bau_sem_contar'), '1');
});

test('desligar volta a contar e limpa a chave', () => {
  setOptOut(true);
  setOptOut(false);
  assert.equal(isOptedOut(), false);
  assert.equal(store.has('cade_meu_bau_sem_contar'), false);
});

// A fiação no painel é o que faz o interruptor existir no PWA instalado,
// onde não dá pra abrir o app com ?semcontar=1.
test('AccountPanel tem o interruptor ligado em isOptedOut/setOptOut', () => {
  const panel = readFileSync(new URL('../components/AccountPanel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /Não contar minhas visitas neste aparelho/);
  assert.match(panel, /role="switch"/);
  assert.match(panel, /isOptedOut\(\)/);
  assert.match(panel, /setOptOut\(/);
});
