import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUSCA_OK_EVENT,
  LEGACY_DISMISSED_KEY,
  SNOOZE_KEY,
  SNOOZE_MS,
  getVisits,
  hasSeenValue,
  hasSuccessfulSearch,
  isSnoozed,
  markSuccessfulSearch,
  recordVisit,
  shouldShowInstallBanner,
  detectInstallPlatform,
  isStandaloneInstalled,
  snoozeInstall,
} from '../utils/pwaInstall.ts';

// localStorage falso (só o que a lógica usa)
class FakeStore {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

const NOW = 1_800_000_000_000;

test('recordVisit conta as visitas', () => {
  const s = new FakeStore();
  assert.equal(getVisits(s), 0);
  assert.equal(recordVisit(s), 1);
  assert.equal(recordVisit(s), 2);
  assert.equal(getVisits(s), 2);
});

test('convite já pode aparecer na 1ª visita (conversão baixa na regra antiga)', () => {
  const s = new FakeStore();
  recordVisit(s);
  assert.equal(hasSeenValue(s), true);
  assert.equal(hasSuccessfulSearch(s), false);
});

test('viu valor na 2ª visita', () => {
  const s = new FakeStore();
  recordVisit(s);
  recordVisit(s);
  assert.equal(hasSeenValue(s), true);
});

test('viu valor após a primeira busca com resultado, ainda na 1ª visita', () => {
  const s = new FakeStore();
  recordVisit(s);
  markSuccessfulSearch(s);
  assert.equal(hasSuccessfulSearch(s), true);
  assert.equal(hasSeenValue(s), true);
});

test('snooze esconde por no máximo 3 dias', () => {
  assert.equal(SNOOZE_MS, 3 * 24 * 3600 * 1000);
  const s = new FakeStore();
  recordVisit(s);
  snoozeInstall(s, NOW, 1);
  assert.equal(isSnoozed(s, NOW, 1), true);
  assert.equal(isSnoozed(s, NOW + SNOOZE_MS - 1, 1), true);
  assert.equal(isSnoozed(s, NOW + SNOOZE_MS + 1, 1), false);
});

test('snooze expira antes: reaparece na visita seguinte ao dismiss', () => {
  const s = new FakeStore();
  recordVisit(s); // visita 1: dispensou
  snoozeInstall(s, NOW, 1);
  assert.equal(isSnoozed(s, NOW, 1), true);  // mesma visita: não insiste
  assert.equal(isSnoozed(s, NOW, 2), false); // visita seguinte: reaparece
});

test('dismiss antigo permanente vira snooze e a flag é removida', () => {
  const s = new FakeStore();
  recordVisit(s);
  s.setItem(LEGACY_DISMISSED_KEY, 'true');
  assert.equal(isSnoozed(s, NOW, 1), true);
  assert.equal(s.getItem(LEGACY_DISMISSED_KEY), null);
  assert.notEqual(s.getItem(SNOOZE_KEY), null);
  // Segunda checagem usa o snooze gravado na migração
  assert.equal(isSnoozed(s, NOW, 1), true);
  assert.equal(isSnoozed(s, NOW + SNOOZE_MS + 1, 1), false);
});

test('shouldShowInstallBanner: só com valor visto, sem snooze e sem instalar', () => {
  const base = { installed: false, snoozed: false, seenValue: true };
  assert.equal(shouldShowInstallBanner(base), true);
  assert.equal(shouldShowInstallBanner({ ...base, seenValue: false }), false);
  assert.equal(shouldShowInstallBanner({ ...base, snoozed: true }), false);
  assert.equal(shouldShowInstallBanner({ ...base, installed: true }), false);
  // Dentro do APK ja e o aplicativo instalado: nunca convidar.
  assert.equal(shouldShowInstallBanner({ ...base, appNativo: true }), false);
  assert.equal(shouldShowInstallBanner({ ...base, appNativo: false }), true);
});

test('o nome do evento de busca com resultado é estável', () => {
  assert.equal(BUSCA_OK_EVENT, 'cade-meu-bau:busca-ok');
});

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  ipadOs: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  windowsEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; SM-A145M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.39 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0',
  desktopFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
};

test('detectInstallPlatform: iPhone Safari e Chrome no iOS', () => {
  assert.equal(detectInstallPlatform(UA.iphoneSafari, 5), 'iphone-safari');
  assert.equal(detectInstallPlatform(UA.iphoneChrome, 5), 'ios-outro');
});

test('detectInstallPlatform: iPadOS se passa por Mac, mas tem toque', () => {
  assert.equal(detectInstallPlatform(UA.ipadOs, 5), 'ipad-safari');
  assert.equal(detectInstallPlatform(UA.macSafari, 0), 'desktop-safari');
});

test('detectInstallPlatform: PC Chrome/Edge, Android e Firefox', () => {
  assert.equal(detectInstallPlatform(UA.macChrome, 0), 'desktop-chromium');
  assert.equal(detectInstallPlatform(UA.windowsEdge, 0), 'desktop-chromium');
  assert.equal(detectInstallPlatform(UA.androidChrome, 5), 'android');
  assert.equal(detectInstallPlatform(UA.androidFirefox, 5), 'android');
  assert.equal(detectInstallPlatform(UA.desktopFirefox, 0), 'desktop-outro');
});

test('isStandaloneInstalled: display-mode ou legado do iOS', () => {
  assert.equal(isStandaloneInstalled(true, undefined), true);
  assert.equal(isStandaloneInstalled(false, true), true);
  assert.equal(isStandaloneInstalled(false, false), false);
  assert.equal(isStandaloneInstalled(false, undefined), false);
});
