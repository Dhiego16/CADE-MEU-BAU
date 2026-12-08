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

const NAV_HEIGHT_PX = 68; // botão h-14 (56px) + p-1.5 (12px)
const NAV_BOTTOM_OFFSET_PX = 12;
const MIN_AIR_PX = 40; // respiro mínimo entre a ponta da barra e o fim do conteúdo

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

test('BottomNav: altura e folga usadas no cálculo não mudaram sem aviso', () => {
  const nav = readFileSync(join(root, 'components/BottomNav.tsx'), 'utf8');
  assert.ok(nav.includes('h-14'), 'botão da barra não tem mais h-14 (a altura usada no cálculo mudou)');
  assert.ok(nav.includes('p-1.5'), 'barra não tem mais p-1.5 (a altura usada no cálculo mudou)');
  assert.ok(
    nav.includes("bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)'"),
    'folga inferior da barra mudou (o cálculo do respiro precisa ser revisto)',
  );
});
