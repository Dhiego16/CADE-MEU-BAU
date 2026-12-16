import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  FAVORITE_HINT_LAST_SHOWN_KEY,
  chooseFavoriteHintLine,
  localDateKey,
  markFavoriteHintShown,
  readFavoriteHintLastShown,
  shouldShowFavoriteHint,
} from '../utils/favoriteHint.ts';

const base = {
  searchSource: 'manual',
  favoritesCount: 0,
  visibleLinesCount: 3,
  isLoading: false,
  hasError: false,
  blocked: false,
  lastShownDate: null,
  today: '2026-12-16',
};

test('aviso de favoritar: busca manual com resultado e sem favoritos mostra', () => {
  assert.equal(shouldShowFavoriteHint(base), true);
});

test('aviso de favoritar: só busca manual dispara', () => {
  for (const searchSource of ['history', 'nearby', 'suggestion', 'map', 'link', 'refresh', null, undefined]) {
    assert.equal(shouldShowFavoriteHint({ ...base, searchSource }), false, String(searchSource));
  }
});

test('aviso de favoritar: quem já tem favorito não vê', () => {
  assert.equal(shouldShowFavoriteHint({ ...base, favoritesCount: 1 }), false);
  assert.equal(shouldShowFavoriteHint({ ...base, favoritesCount: 5 }), false);
});

test('aviso de favoritar: no máximo uma vez por dia', () => {
  assert.equal(shouldShowFavoriteHint({ ...base, lastShownDate: '2026-12-16' }), false);
  assert.equal(shouldShowFavoriteHint({ ...base, lastShownDate: '2026-12-15' }), true);
});

test('aviso de favoritar: não mostra carregando, com erro, sem resultado ou com modal aberto', () => {
  assert.equal(shouldShowFavoriteHint({ ...base, isLoading: true }), false);
  assert.equal(shouldShowFavoriteHint({ ...base, hasError: true }), false);
  assert.equal(shouldShowFavoriteHint({ ...base, visibleLinesCount: 0 }), false);
  assert.equal(shouldShowFavoriteHint({ ...base, blocked: true }), false);
});

test('aviso de favoritar: dia é o local, com zeros à esquerda', () => {
  assert.equal(localDateKey(new Date(2026, 11, 16, 23, 59)), '2026-12-16');
  assert.equal(localDateKey(new Date(2027, 0, 5, 0, 1)), '2027-01-05');
});

test('aviso de favoritar: grava e lê o dia da exibição no aparelho', () => {
  const data = new Map();
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
  assert.equal(readFavoriteHintLastShown(storage), null);
  markFavoriteHintShown(storage, '2026-12-16');
  assert.equal(data.get(FAVORITE_HINT_LAST_SHOWN_KEY), '2026-12-16');
  assert.equal(readFavoriteHintLastShown(storage), '2026-12-16');
});

test('aviso de favoritar: armazenamento quebrado não quebra a busca', () => {
  const storage = {
    getItem: () => { throw new Error('sem acesso'); },
    setItem: () => { throw new Error('sem acesso'); },
  };
  assert.equal(readFavoriteHintLastShown(storage), null);
  assert.doesNotThrow(() => markFavoriteHintShown(storage, '2026-12-16'));
});

test('aviso de favoritar: destaca a linha digitada, senão a primeira visível', () => {
  const lines = [{ number: '327' }, { number: '081' }, { number: '110' }];
  assert.equal(chooseFavoriteHintLine(lines, '81').number, '081');
  assert.equal(chooseFavoriteHintLine(lines, '081').number, '081');
  assert.equal(chooseFavoriteHintLine(lines, '').number, '327');
  assert.equal(chooseFavoriteHintLine(lines, '999').number, '327');
  assert.equal(chooseFavoriteHintLine([], '327'), null);
});

test('aviso de favoritar: fiação no App fecha ao favoritar e respeita modal aberto', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.match(app, /shouldShowFavoriteHint\(\{/);
  assert.match(app, /favorites\.length > 0 \|\| activeTab !== 'search'/);
  assert.match(app, /showTour \|\| !!notifications\.showAlertModal/);
  assert.match(app, /markSearchSource\('refresh'\)/);
  assert.match(app, /onShown=\{\(\) => markFavoriteHintShown\(localStorage\)\}/);
});

test('aviso de favoritar: balão não bloqueia a estrela e fecha fácil', () => {
  const tour = readFileSync(new URL('../components/FavoriteHintTour.tsx', import.meta.url), 'utf8');
  assert.match(tour, /pointer-events-none/);
  assert.match(tour, /pointer-events-auto/);
  assert.match(tour, /aria-label="Fechar dica de favoritos"/);
  assert.match(tour, />\s*Entendi\s*</);
  assert.match(tour, /StarIcon/);
  assert.doesNotMatch(tour, /window\.(confirm|alert)/);
});

test('aviso de favoritar: botão da estrela é identificável no card', () => {
  const card = readFileSync(new URL('../components/BusLineCard.tsx', import.meta.url), 'utf8');
  assert.match(card, /data-favorite-button/);
  assert.match(card, /data-favorite-key=\{key\}/);
  assert.match(card, /Favoritar linha \$\{line\.number\}/);
});

test('aviso de favoritar: hook registra origem da busca concluída', () => {
  const hook = readFileSync(new URL('../hooks/useBusSearch.ts', import.meta.url), 'utf8');
  assert.match(hook, /setLastCompletedSearch\(\{/);
  assert.match(hook, /source: searchSource/);
  assert.match(hook, /searchSource !== 'refresh'/);
  assert.match(hook, /Atualização automática não substitui a busca do usuário/);
});

test('estrela de favoritar: SVG visível nos dois temas, sem PNG preto', () => {
  const card = readFileSync(new URL('../components/BusLineCard.tsx', import.meta.url), 'utf8');
  // O PNG antigo de "não favoritado" era preto puro com opacity 0.4:
  // invisível no card escuro (bg-slate-900) — o botão "sumia".
  assert.ok(!card.includes('no_favorito.png'));
  assert.ok(!card.includes('favorito.png'));
  assert.ok(card.includes('<StarIcon'));
  assert.ok(card.includes('filled={isFav}'));
  // Botão continua identificável para o destaque do tour guiado.
  assert.ok(card.includes('data-favorite-button'));
  const icons = readFileSync(new URL('../components/icons.tsx', import.meta.url), 'utf8');
  assert.ok(icons.includes("fill={filled ? 'currentColor' : 'none'}"));
});
