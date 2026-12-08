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
