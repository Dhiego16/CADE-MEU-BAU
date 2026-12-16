import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Toque no logo "CADÊ MEU BAÚ?" volta para a tela inicial: botão de
// verdade no cabeçalho, fiação no App limpando a busca e rolando ao
// topo, sem disparar por baixo de modal/tour aberto.

const header = readFileSync(new URL('../components/AppHeader.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');

test('logo é botão acessível que chama onGoHome', () => {
  assert.match(header, /aria-label="Voltar para a tela inicial"/);
  assert.match(header, /onClick=\{\(\) => \{ onGoHome\?\.\(\); haptic\(30\); \}\}/);
  assert.match(header, /CADÊ MEU BAÚ\?/);
});

test('App fia onGoHome e volta à Busca limpa no topo', () => {
  assert.match(app, /onGoHome=\{goHome\}/);
  assert.match(app, /const goHome = useCallback\(\(\) => \{[\s\S]*?setActiveTab\('search'\);[\s\S]*?setStopId\(''\);[\s\S]*?setLineFilter\(''\);[\s\S]*?setDestFilter\(''\);[\s\S]*?limparBusca\(\);[\s\S]*?window\.scrollTo\(\{ top: 0/);
});

test('goHome não dispara com modal/tour aberto', () => {
  assert.match(app, /const goHome = useCallback\(\(\) => \{\s*if \(pullBlocked\) return;/);
});
