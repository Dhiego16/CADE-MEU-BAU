import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');

// Bug: a barra de navegação inferior flutuante cobria parcialmente o botão
// "Relatar lotação" do primeiro card na posição inicial da rolagem — o
// texto ficava meio escondido atrás da barra. Causa: o respiro no fim do
// conteúdo rolável (pb-36 = 144px) deixava só ~30px de folga acima da
// barra no iPhone. A barra ocupa 80px acima da safe-area inferior (68px
// de altura + 12px de folga), então o fim da lista precisa de um respiro
// maior que isso, com folga de sobra, para nenhum botão ficar escondido.
//
// Segunda parte do bug: o respiro no fim só resolve o FIM da lista. O
// container rolável vai até o fim da tela, então o conteúdo desliza por
// baixo da barra em qualquer posição da rolagem — na posição inicial, os
// botões "Relatar lotação" e "Ver linha ao vivo" do primeiro card ficavam
// atrás dela. A correção é levantar a borda inferior do próprio container
// para cima da barra (marginBottom), em vez de depender só do respiro no
// fim: assim o conteúdo nunca aparece por baixo da barra.

const NAV_HEIGHT_PX = 68; // botão h-14 (56px) + p-1.5 (12px)
const NAV_BOTTOM_OFFSET_PX = 12;
const MIN_AIR_PX = 40; // respiro mínimo entre a ponta da barra e o fim do conteúdo
const CONTAINER_AIR_PX = 12; // respiro entre a borda do container e a ponta da barra

test('container principal: respiro inferior maior que a barra flutuante + folga', () => {
  const app = readFileSync(join(root, 'App.tsx'), 'utf8');
  assert.ok(app.includes('overflow-y-auto'), 'container rolável principal não encontrado');
  const m = app.match(/paddingBottom:\s*'calc\(env\(safe-area-inset-bottom, 0px\)\s*\+\s*(\d+)px\)'/);
  assert.ok(m, 'container principal sem paddingBottom com safe-area inferior');
  const pad = Number(m[1]);
  const needed = NAV_HEIGHT_PX + NAV_BOTTOM_OFFSET_PX + MIN_AIR_PX;
  assert.ok(
    pad >= needed,
    `respiro inferior de ${pad}px é menor que o necessário (${needed}px): o fim da lista ficaria atrás da barra flutuante`,
  );
});

test('container principal: borda inferior termina acima da barra flutuante', () => {
  const app = readFileSync(join(root, 'App.tsx'), 'utf8');
  assert.ok(app.includes('overflow-y-auto'), 'container rolável principal não encontrado');
  const m = app.match(/marginBottom:\s*'calc\(env\(safe-area-inset-bottom, 0px\)\s*\+\s*(\d+)px\)'/);
  assert.ok(m, 'container principal sem marginBottom com safe-area inferior: o conteúdo desliza por baixo da barra em qualquer posição da rolagem');
  const margin = Number(m[1]);
  const needed = NAV_HEIGHT_PX + NAV_BOTTOM_OFFSET_PX + CONTAINER_AIR_PX;
  assert.ok(
    margin >= needed,
    `margem inferior de ${margin}px é menor que o necessário (${needed}px): a borda do container fica abaixo da ponta da barra e o conteúdo passa por baixo dela`,
  );
});

test('BottomNav: altura e folga usadas no cálculo não mudaram sem aviso', () => {
  const nav = readFileSync(join(root, 'components/BottomNav.tsx'), 'utf8');
  assert.ok(nav.includes('h-14'), 'botão da barra não tem mais h-14 (a altura usada no cálculo mudou)');
  assert.ok(nav.includes('p-1.5'), 'barra não tem mais p-1.5 (a altura usada no cálculo mudou)');
  assert.ok(
    nav.includes("bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)'"),
    'folga inferior da barra mudou (o cálculo do respiro precisa ser revisto)',
  );
});

// Liquid Glass (19/12/2026, reel "Liquid glass navigation, 4 ways"
// aprovado pelo Dhiego): a barra já era flutuante de vidro, mas o efeito
// era fraco — o conteúdo não passa por baixo dela (margem acima), então
// sem brilho de borda/glow o vidro some sobre o fundo sólido. Estes
// testes travam o essencial sem depender de pixel: backdrop com blur +
// saturação, lente deslizando com elasticidade, foco visível de teclado,
// reduced-motion cobrindo a barra inteira e rótulo que cabe em tela
// estreita sem desalinhar a lente (botões de largura igual).
test('BottomNav liquid glass: vidro com backdrop, brilho de borda e glow', () => {
  const nav = readFileSync(join(root, 'components/BottomNav.tsx'), 'utf8');
  const app = readFileSync(join(root, 'App.tsx'), 'utf8');
  assert.ok(/backdrop-filter:\s*blur\(\d+px\)\s*saturate\(\d+%\)/.test(nav), 'barra sem backdrop-filter blur+saturate');
  assert.ok(nav.includes('-webkit-backdrop-filter'), 'barra sem backdrop-filter do Safari (-webkit-)');
  assert.ok(nav.includes('.lg-nav-bar::after'), 'barra sem brilho especular de borda (::after)');
  assert.ok(nav.includes('lg-nav-glow'), 'barra sem glow ambiente atrás da cápsula');
  assert.ok(app.includes('@supports not ((backdrop-filter:'), 'sem fallback opaco onde não há backdrop-filter');
  assert.ok(nav.includes('prefers-reduced-transparency'), 'barra sem desligar o vidro em reduced-transparency');
});

test('BottomNav liquid glass: lente desliza entre as abas com elasticidade', () => {
  const nav = readFileSync(join(root, 'components/BottomNav.tsx'), 'utf8');
  assert.ok(nav.includes('translateX(${activeIndex * 100}%)'), 'lente não desliza pela aba ativa');
  assert.ok(/transition:\s*'transform \d+ms cubic-bezier\(0\.34, 1\.\d+, 0\.64, 1\)'/.test(nav), 'lente sem transição elástica');
  assert.ok(nav.includes("width: 'calc((100% - 12px) / 5)'"), 'lente sem largura de 1/5 da barra');
  assert.ok(nav.includes('lgLensSettle'), 'lente sem assentamento líquido ao chegar na aba');
  assert.ok(nav.includes("aria-current={active ? 'page' : undefined}"), 'aba ativa sem aria-current');
});

test('BottomNav liquid glass: foco visível, toque sutil e reduced-motion completo', () => {
  const nav = readFileSync(join(root, 'components/BottomNav.tsx'), 'utf8');
  assert.ok(nav.includes('.lg-nav-btn:focus-visible'), 'botão da barra sem foco visível de teclado');
  assert.ok(nav.includes('active:scale-95'), 'feedback de toque da barra mudou (esperado scale sutil)');
  const rm = nav.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n  \}/);
  assert.ok(rm, 'barra sem bloco prefers-reduced-motion');
  for (const sel of ['.lg-nav-lens', '.lg-nav-btn', '.lg-nav-icon', '.lg-nav-lens-inner']) {
    assert.ok(rm[1].includes(sel), `reduced-motion não cobre ${sel}`);
  }
});

test('BottomNav liquid glass: rótulos cabem em tela estreita sem desalinhar a lente', () => {
  const nav = readFileSync(join(root, 'components/BottomNav.tsx'), 'utf8');
  assert.ok(nav.includes('min-w-0 flex-1'), 'botões sem min-w-0: larguras desiguais desalinham a lente de 1/5');
  assert.ok(nav.includes('whitespace-nowrap'), 'rótulo da aba pode quebrar em duas linhas');
  assert.ok(nav.includes('text-[8px]'), 'rótulo sem tamanho menor para tela estreita (Favoritos aperta)');
  assert.ok(nav.includes('min-w-4'), 'contador de favoritos sem largura mínima flexível (9+ aperta)');
});

// Conferência visual de 19/12/2026: o rótulo FAVORITOS vazava das
// pontas da lente ativa (círculo completo curva bem na altura do
// rótulo) e o ícone do SitPass, azul bem clarinho, lavava no tema
// claro. Correção sem mudar o visual aprovado: lente com raio de
// 20px, rótulo longo condensado na horizontal e reforço de contraste
// só no ícone do SitPass no claro.
test('BottomNav liquid glass: FAVORITOS dentro da lente e SitPass legível no claro', () => {
  const nav = readFileSync(join(root, 'components/BottomNav.tsx'), 'utf8');
  assert.ok(nav.includes('rounded-[20px]'), 'lente voltou a ser círculo completo: o rótulo longo vaza das pontas');
  assert.ok(nav.includes('label.length >= 7'), 'rótulo longo (Favoritos/SitPass) sem tratamento próprio');
  assert.ok(nav.includes("transform: 'scaleX(0.86)'"), 'rótulo longo sem condensação horizontal para caber na lente');
  assert.ok(nav.includes('tracking-[0.02em]'), 'rótulo longo com espaçamento largo demais para a lente');
  assert.ok(nav.includes("tab === 'sitpass' && lightTheme"), 'reforço do SitPass não está limitado ao tema claro');
  assert.ok(nav.includes('saturate(1.6) contrast(1.25) brightness(0.8)'), 'ícone do SitPass sem reforço de contraste no tema claro');
});

test('MapTab: container fixo também termina acima da barra flutuante', () => {
  const map = readFileSync(join(root, 'components/tabs/MapTab.tsx'), 'utf8');
  const m = map.match(/bottom:\s*'calc\(env\(safe-area-inset-bottom, 0px\)\s*\+\s*(\d+)px\)'/);
  assert.ok(m, 'MapTab sem bottom com safe-area inferior');
  const bottom = Number(m[1]);
  const needed = NAV_HEIGHT_PX + NAV_BOTTOM_OFFSET_PX;
  assert.ok(
    bottom >= needed,
    `MapTab termina a ${bottom}px da base, menor que a barra (${needed}px): o mapa ficaria atrás da barra flutuante`,
  );
});
