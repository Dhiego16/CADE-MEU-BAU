import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Indexação no domínio próprio: robots.txt e sitemap.xml de verdade em
// public/ (sem eles, o fallback SPA devolvia o HTML do app e confundia o
// Google), e canonical próprio em cada página pública.
const root = fileURLToPath(new URL('../', import.meta.url));
const robots = readFileSync(join(root, 'public/robots.txt'), 'utf8');
const sitemap = readFileSync(join(root, 'public/sitemap.xml'), 'utf8');
const index = readFileSync(join(root, 'index.html'), 'utf8');
const landing = readFileSync(join(root, 'public/landing.html'), 'utf8');

test('robots.txt libera o app, bloqueia a API e aponta o sitemap', () => {
  assert.match(robots, /^User-agent: \*$/m);
  assert.match(robots, /^Allow: \/$/m);
  assert.match(robots, /^Disallow: \/api\/$/m);
  assert.match(robots, /^Sitemap: https:\/\/cademeubau\.com\.br\/sitemap\.xml$/m);
});

test('sitemap.xml lista as páginas públicas no domínio novo', () => {
  assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(locs, [
    'https://cademeubau.com.br/',
    'https://cademeubau.com.br/sobre',
  ]);
  for (const lastmod of sitemap.matchAll(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/g)) {
    assert.ok(!Number.isNaN(Date.parse(lastmod[1])), `lastmod válido: ${lastmod[1]}`);
  }
});

test('canonical próprio na home e na /sobre', () => {
  assert.match(index, /<link rel="canonical" href="https:\/\/cademeubau\.com\.br\/" \/>/);
  assert.match(landing, /<link rel="canonical" href="https:\/\/cademeubau\.com\.br\/sobre" \/>/);
});

test('/sobre com título e descrição para busca', () => {
  assert.match(landing, /<title>[^<]*[Ôô]nibus em tempo real em Goiânia[^<]*<\/title>/);
  const description = landing.match(/<meta name="description" content="([^"]*)" \/>/)?.[1] ?? '';
  assert.match(description, /Goiânia/);
  assert.match(description, /Senador Canedo/);
  assert.match(description, /tempo real/);
});

test('dados estruturados do app na home e na /sobre', () => {
  for (const html of [index, landing]) {
    const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
    assert.ok(raw, 'bloco ld+json presente');
    const data = JSON.parse(raw);
    assert.equal(data['@type'], 'WebApplication');
    assert.equal(data.name, 'Cadê meu Baú?');
    assert.match(data.url, /^https:\/\/cademeubau\.com\.br\/?$/);
    assert.equal(data.inLanguage, 'pt-BR');
    assert.equal(data.offers.price, '0');
  }
});

test('favicon leve e em múltiplos de 48px na home e na /sobre', () => {
  // O Google mostra o favicon ao lado do resultado; com /logo.png (512px,
  // 375 KB) sem sizes e sem /favicon.ico, ele caía no globo genérico.
  for (const html of [index, landing]) {
    assert.match(html, /<link rel="icon" href="\/favicon\.ico" sizes="16x16 32x32 48x48" \/>/);
    for (const size of [48, 96, 192]) {
      assert.match(
        html,
        new RegExp(`<link rel="icon" type="image/png" sizes="${size}x${size}" href="/favicon-${size}\\.png" />`),
      );
    }
    assert.doesNotMatch(html, /<link rel="icon"[^>]*href="\/logo\.png"/);
  }
  const ico = readFileSync(join(root, 'public/favicon.ico'));
  assert.deepEqual([...ico.subarray(0, 4)], [0, 0, 1, 0], 'favicon.ico binário de verdade');
  for (const size of [48, 96, 192]) {
    const png = readFileSync(join(root, `public/favicon-${size}.png`));
    assert.equal(png.readUInt32BE(16), size, `favicon-${size}.png largura`);
    assert.equal(png.readUInt32BE(20), size, `favicon-${size}.png altura`);
    assert.ok(png.length < 100_000, `favicon-${size}.png leve`);
  }
});

// Preparo para a /sobre virar sitelink embaixo do resultado principal:
// quem decide é o Google, mas o nosso lado precisa estar consistente —
// link interno visível com âncora clara saindo da home, título próprio
// de página "Sobre", WebSite na home e AboutPage na /sobre.
const app = readFileSync(join(root, 'App.tsx'), 'utf8');

test('home tem link interno visível para a /sobre com âncora clara', () => {
  assert.match(app, /<a\s+href="\/sobre"/);
  assert.match(app, />\s*Sobre o app\s*<\/a>/);
});

test('sitemap dá prioridade alta para home e /sobre', () => {
  assert.match(sitemap, /<loc>https:\/\/cademeubau\.com\.br\/<\/loc>[\s\S]*?<priority>1\.0<\/priority>/);
  assert.match(sitemap, /<loc>https:\/\/cademeubau\.com\.br\/sobre<\/loc>[\s\S]*?<priority>0\.9<\/priority>/);
});

test('/sobre se apresenta como página Sobre no título', () => {
  assert.match(landing, /<title>Sobre o app — Cadê meu Baú\?/);
});

test('WebSite na home e AboutPage na /sobre', () => {
  const blocos = (html) =>
    [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) =>
      JSON.parse(m[1]),
    );
  const site = blocos(index).find((d) => d['@type'] === 'WebSite');
  assert.ok(site, 'WebSite presente na home');
  assert.equal(site.url, 'https://cademeubau.com.br/');
  const sobre = blocos(landing).find((d) => d['@type'] === 'AboutPage');
  assert.ok(sobre, 'AboutPage presente na /sobre');
  assert.equal(sobre.name, 'Sobre o app');
  assert.equal(sobre.url, 'https://cademeubau.com.br/sobre');
  assert.equal(sobre.isPartOf.url, 'https://cademeubau.com.br/');
});
