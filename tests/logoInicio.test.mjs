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
  assert.match(app, /const goHome = useCallback\(\(\) => \{[\s\S]*?setActiveTab\('search'\);[\s\S]*?setStopId\(''\);[\s\S]*?setLineFilter\(''\);[\s\S]*?setDestFilter\(''\);[\s\S]*?limparBusca\(\);/);
});

test('goHome rola o contêiner interno, não a janela', () => {
  // A rolagem é da div .app-container (layout h-screen overflow-hidden);
  // window.scrollTo não move nada e a página ficava rolada nos resultados.
  assert.doesNotMatch(app, /window\.scrollTo/);
  assert.match(app, /ref=\{scrollContainerRef\}[\s\S]*?className="flex-grow overflow-y-auto app-container/);
  assert.match(app, /requestAnimationFrame\(\(\) => \{\s*scrollContainerRef\.current\?\.scrollTo\(\{ top: 0, behavior: 'smooth' \}\);/);
});

test('goHome não dispara com modal/tour aberto', () => {
  assert.match(app, /const goHome = useCallback\(\(\) => \{\s*if \(pullBlocked\) return;/);
});
