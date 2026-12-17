import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// O tour guiado substitui o modal de 4 passos da primeira abertura: overlay
// escuro com recorte sobre o elemento da vez + balão com Próximo / Voltar /
// Pular. Os testes garantem: os 6 passos na ordem certa, cada passo com o
// alvo (data-tour) que existe de verdade nos componentes, a troca de aba ao
// avançar, a persistência na mesma chave do tutorial antigo (para quem já
// viu não ver de novo), o balão renderizado sem emoji e o modal antigo
// removido sem deixar referência morta.
const root = fileURLToPath(new URL('..', import.meta.url));
const outFile = join(
  fileURLToPath(new URL('../node_modules/.cache/', import.meta.url)),
  `guided-tour-test-${process.pid}.mjs`,
);
buildSync({
  entryPoints: [fileURLToPath(new URL('../components/GuidedTour.tsx', import.meta.url))],
  bundle: true,
  format: 'esm',
  platform: 'node',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react-dom/server'],
  outfile: outFile,
  logLevel: 'silent',
});

const { default: GuidedTour, TOUR_STEPS, TOUR_DONE_KEY, computeTooltipPlacement } = await import(pathToFileURL(outFile).href);

const theme = { card: 'bg-zinc-900', subtext: 'text-zinc-400', text: 'text-white' };
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u;

function render(step) {
  return renderToStaticMarkup(React.createElement(GuidedTour, {
    step,
    lightTheme: false,
    theme,
    onNext: () => {},
    onBack: () => {},
    onSkip: () => {},
    onFinish: () => {},
  }));
}

test('tour tem 6 passos na ordem pedida, cada um com alvo e aba', () => {
  assert.equal(TOUR_STEPS.length, 7);
  assert.deepEqual(TOUR_STEPS.map(s => s.id), ['search', 'favs', 'route', 'map', 'sitpass', 'account', 'alerts']);
  assert.deepEqual(TOUR_STEPS.map(s => s.tab), ['search', 'favs', 'route', 'map', 'sitpass', null, null]);
  for (const s of TOUR_STEPS) {
    assert.match(s.target, /^\[data-tour="[^"]+"\]$/);
    assert.ok(s.title.length > 0 && s.desc.length > 0);
    assert.ok(s.icon.startsWith('/'));
    assert.ok(!EMOJI.test(s.title + s.desc), `emoji no passo ${s.id}`);
  }
});

test('o ícone de cada passo existe de verdade em public/ (sem imagem quebrada)', () => {
  for (const s of TOUR_STEPS) {
    assert.ok(
      existsSync(join(root, 'public', s.icon)),
      `ícone do passo ${s.id} não existe: public${s.icon}`,
    );
  }
});

test('usa a mesma chave do tutorial antigo (quem já viu não vê de novo)', () => {
  assert.equal(TOUR_DONE_KEY, 'cade_meu_bau_onboarding_done');
});

test('os alvos data-tour existem de verdade nos componentes', () => {
  const bottomNav = readFileSync(join(root, 'components/BottomNav.tsx'), 'utf8');
  for (const tab of ['search', 'favs', 'route', 'map', 'sitpass']) {
    assert.ok(bottomNav.includes(`data-tour={\`tab-$\{tab}\`}`), `BottomNav sem data-tour tab-${tab}`);
  }
  const header = readFileSync(join(root, 'components/AppHeader.tsx'), 'utf8');
  assert.ok(header.includes('data-tour="alerts-bell"'), 'AppHeader sem data-tour alerts-bell');
  assert.ok(header.includes('data-tour="account-button"'), 'AppHeader sem data-tour account-button');
  const search = readFileSync(join(root, 'components/tabs/SearchTab.tsx'), 'utf8');
  assert.ok(search.includes('data-tour="search-field"'), 'SearchTab sem data-tour search-field');
  assert.ok(search.includes('Ver o tour novamente'), 'SearchTab sem botão para rever o tour');
});

test('passo 0: balão da Busca, sem Voltar, com Próximo e Pular', () => {
  const html = render(0);
  assert.ok(html.includes('Busca'));
  assert.ok(html.includes('Próximo'));
  assert.ok(html.includes('Pular tour'));
  assert.ok(!html.includes('Voltar'));
  assert.ok(!html.includes('Vamos lá!'));
  assert.ok(html.includes('Passo 1 de 7'));
  assert.equal((html.match(/h-1\.5 rounded-full/g) || []).length, 7);
  assert.ok(!EMOJI.test(html), 'emoji no balão do passo 0');
});

test('passo do meio: tem Voltar e Próximo', () => {
  const html = render(2);
  assert.ok(html.includes('Rota'));
  assert.ok(html.includes('Voltar'));
  assert.ok(html.includes('Próximo'));
  assert.ok(html.includes('Passo 3 de 7'));
  assert.ok(!EMOJI.test(html));
});

test('passo da conta: destaca o botão de perfil no topo', () => {
  const html = render(5);
  assert.ok(html.includes('Sua conta'));
  assert.ok(html.includes('Passo 6 de 7'));
  assert.ok(!EMOJI.test(html));
});

test('último passo: Vamos lá! no lugar de Próximo, com Voltar', () => {
  const html = render(6);
  assert.ok(html.includes('Alertas'));
  assert.ok(html.includes('Vamos lá!'));
  assert.ok(!html.includes('Próximo'));
  assert.ok(html.includes('Voltar'));
  assert.ok(html.includes('Passo 7 de 7'));
  assert.ok(!EMOJI.test(html));
});

test('posicionamento do balão: acima quando o elemento está embaixo, abaixo quando está em cima', () => {
  const vp = { width: 390, height: 844 };
  // Aba da barra inferior (em baixo): balão acima.
  const nav = computeTooltipPlacement({ top: 760, left: 160, width: 70, height: 56 }, vp, 340, 280);
  assert.equal(nav.place, 'above');
  assert.ok(nav.top + 280 <= 760 - 12);
  // Campo de busca (em cima): balão abaixo.
  const field = computeTooltipPlacement({ top: 180, left: 20, width: 350, height: 90 }, vp, 340, 280);
  assert.equal(field.place, 'below');
  assert.ok(field.top >= 180 + 90 + 12);
  // Balão nunca sai da tela (horizontal e vertical).
  for (const p of [nav, field]) {
    assert.ok(p.left >= 12 && p.left + 340 <= vp.width - 12);
    assert.ok(p.top >= 12 && p.top + 280 <= vp.height - 12);
  }
  // Sem elemento: cartão embaixo, dentro da tela.
  const none = computeTooltipPlacement(null, vp, 340, 280);
  assert.equal(none.place, 'center');
  assert.ok(none.top + 280 <= vp.height - 12);
});

test('o modal antigo foi removido e não há referência morta a ele', () => {
  assert.equal(existsSync(join(root, 'components/modals/OnboardingModal.tsx')), false);
  const app = readFileSync(join(root, 'App.tsx'), 'utf8');
  assert.ok(!app.includes('OnboardingModal'));
  assert.ok(!app.includes('showOnboarding') && !app.includes('onboardingStep'));
  assert.ok(app.includes('GuidedTour'));
  assert.ok(app.includes('goToTourStep'));
});

test('tema claro: título do tour e "Mapa de Pontos" usam a cor de texto do tema (não branco sobre branco)', () => {
  const lightThemeTokens = { card: 'bg-white border-gray-200', subtext: 'text-gray-500', text: 'text-gray-900' };
  const html = renderToStaticMarkup(React.createElement(GuidedTour, {
    step: 0,
    lightTheme: true,
    theme: lightThemeTokens,
    onNext: () => {},
    onBack: () => {},
    onSkip: () => {},
    onFinish: () => {},
  }));
  assert.ok(html.includes('text-gray-900'), 'título do tour sem a cor de texto do tema claro');
  assert.ok(!html.includes('text-white'), 'título do tour ainda branco no tema claro');
  assert.ok(html.includes('bg-gray-300'), 'pontinhos inativos do tour invisíveis no tema claro');
  assert.ok(!html.includes('bg-white/20'), 'pontinhos do tour ainda brancos no tema claro');

  const mapTab = readFileSync(join(root, 'components/tabs/MapTab.tsx'), 'utf8');
  assert.ok(
    mapTab.includes('${theme.text}`}>Mapa de Pontos'),
    'título "Mapa de Pontos" do onboarding sem a cor de texto do tema',
  );
  assert.ok(!mapTab.includes('text-white leading-tight">Mapa de Pontos'));
  assert.ok(
    mapTab.includes("lightTheme ? 'bg-gray-300' : 'bg-white/20'"),
    'alça do painel do mapa invisível no tema claro',
  );
});
