import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Tutorialzinho de instalacao do APK: todo ponto onde o Android baixa o app
// avisa antes do Play Protect/fonte desconhecida, para ninguem travar.
const root = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');
const landing = read('public/landing.html');
const modal = read('components/modals/IosInstallModal.tsx');
const usePWA = read('hooks/usePWA.ts');
const app = read('App.tsx');

test('modal Android: 5 passos com Play Protect e botao de baixar', () => {
  assert.match(modal, /Play Protect/);
  assert.match(modal, /Instalar mesmo assim/);
  assert.match(modal, /Mais detalhes/);
  assert.match(modal, /Apague o ícone antigo/);
  assert.match(modal, /Baixar o app agora/);
  assert.match(modal, /onDownload/);
});

test('banner Android abre o tutorial antes de baixar', () => {
  assert.match(usePWA, /setShowIosInstructions\(true\)/);
  assert.match(usePWA, /const downloadApk/);
  assert.match(app, /onDownload=\{pwa\.downloadApk\}/);
});

test('/sobre: tutorial no painel, topo/fim e secao Android', () => {
  assert.match(landing, /pwaStepsDownload/);
  assert.match(landing, /Play Protect/);
  assert.match(landing, /Instalar mesmo assim/);
  assert.match(landing, /Apague o ícone antigo/);
  assert.match(landing, /apagar o ícone antigo/);
});

test('/sobre Android: botao Usar sem baixar entre baixar e Ver como funciona', () => {
  assert.match(landing, /id="heroSemBaixar" hidden>Usar sem baixar/);
  assert.match(landing, /id="finalSemBaixar" hidden>Usar sem baixar/);
  assert.match(landing, /heroSemBaixar', 'finalSemBaixar'/);
  assert.ok(landing.indexOf('id="heroCta"') < landing.indexOf('id="heroSemBaixar"'));
  assert.ok(landing.indexOf('id="heroSemBaixar"') < landing.indexOf('Ver como funciona'));
});

test('/sobre: botao Voltar para os horarios no topo, levando pra tela inicial', () => {
  assert.match(landing, /class="voltar-row"/);
  assert.match(landing, /href="\/">.*Voltar para os horários/s);
  assert.ok(landing.indexOf('Voltar para os horários') < landing.indexOf('Saiba quando'));
});
