import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const vercel = JSON.parse(
  readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'),
);
const redirects = vercel.redirects ?? [];

test('redirect do domínio antigo vale só para o host cademeubau.vercel.app', () => {
  assert.ok(redirects.length >= 2);
  for (const r of redirects) {
    assert.deepEqual(r.has, [
      { type: 'host', value: 'cademeubau\\.vercel\\.app' },
    ]);
    assert.equal(r.permanent, true);
    assert.ok(r.destination.startsWith('https://cademeubau.com.br'));
  }
});

test('redirect de páginas preserva o caminho e exclui /api', () => {
  const regra = redirects.find((r) => r.source !== '/');
  assert.ok(regra, 'regra de páginas existe');
  // Extrai o regex customizado de /:path(<regex>) e simula o casamento.
  const m = regra.source.match(/^\/:path\((.*)\)$/);
  assert.ok(m, `source inesperado: ${regra.source}`);
  const re = new RegExp(`^/(${m[1]})$`);

  // Páginas redirecionam, preservando o caminho.
  for (const caminho of ['/sobre', '/linha/081', '/apix', '/apiary']) {
    assert.equal(re.exec(caminho)?.[1], caminho.slice(1), caminho);
  }
  // /api e /api/* NÃO redirecionam (helper de estatísticas, atalho de voz).
  for (const caminho of ['/api', '/api/ponto', '/api/eventos', '/api/realtimebus']) {
    assert.equal(re.exec(caminho), null, caminho);
  }
  assert.equal(regra.destination, 'https://cademeubau.com.br/:path');
});

test('raiz do domínio antigo redireciona para a raiz do novo', () => {
  const raiz = redirects.find((r) => r.source === '/');
  assert.ok(raiz);
  assert.equal(raiz.destination, 'https://cademeubau.com.br/');
});
