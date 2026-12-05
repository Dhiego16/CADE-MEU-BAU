import test from 'node:test';
import assert from 'node:assert/strict';
import { parseConsent, getConsent, getMeasurementId, tabPagePath, TAB_TITLES, gaPageView, gaEvent } from '../utils/ga4.ts';

test('parseConsent aceita só os dois valores válidos', () => {
  assert.equal(parseConsent('aceito'), 'aceito');
  assert.equal(parseConsent('recusado'), 'recusado');
  assert.equal(parseConsent(null), null);
  assert.equal(parseConsent(''), null);
  assert.equal(parseConsent('granted'), null);
  assert.equal(parseConsent('ACEITO'), null);
});

test('tabPagePath mapeia cada aba para um caminho distinto', () => {
  assert.equal(tabPagePath('search'), '/search');
  assert.equal(tabPagePath('favs'), '/favs');
  assert.equal(tabPagePath('map'), '/map');
  assert.equal(tabPagePath('sitpass'), '/sitpass');
  for (const tab of ['search', 'favs', 'map', 'sitpass']) {
    assert.equal(typeof TAB_TITLES[tab], 'string');
  }
});

test('sem Measurement ID e sem window, nada é enviado e nada quebra', () => {
  // No Node não existe import.meta.env do Vite nem window: tudo vira no-op.
  assert.equal(getMeasurementId(), '');
  assert.equal(getConsent(), null);
  assert.doesNotThrow(() => gaPageView('search'));
  assert.doesNotThrow(() => gaEvent('search', { search_term: '31700' }));
});
