import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Prévia ao compartilhar (WhatsApp/Facebook): cada página tem UM conjunto de
// metadados Open Graph, com og:image absoluta e leve. Tags duplicadas (com
// og:image relativa no segundo conjunto) faziam o WhatsApp desistir da prévia.
const root = fileURLToPath(new URL('../', import.meta.url));
const pages = [
  { name: 'index.html', html: readFileSync(join(root, 'index.html'), 'utf8') },
  { name: 'public/landing.html', html: readFileSync(join(root, 'public/landing.html'), 'utf8') },
];

const metaContent = (html, attr, key) => {
  const re = new RegExp(`<meta\\s+${attr}="${key.replace(/[:]/g, '\\:')}"\\s+content="([^"]*)"`, 'g');
  return [...html.matchAll(re)].map((m) => m[1]);
};

for (const { name, html } of pages) {
  test(`${name}: metadados OG únicos e completos`, () => {
    for (const prop of ['og:type', 'og:site_name', 'og:locale', 'og:title', 'og:description', 'og:url', 'og:image', 'og:image:type', 'og:image:width', 'og:image:height']) {
      assert.equal(metaContent(html, 'property', prop).length, 1, `${prop} deve aparecer uma vez`);
    }
    assert.equal(metaContent(html, 'property', 'og:type')[0], 'website');
    assert.equal(metaContent(html, 'property', 'og:locale')[0], 'pt_BR');
    assert.match(metaContent(html, 'property', 'og:url')[0], /^https:\/\/cademeubau\.com\.br\//);
    assert.equal(metaContent(html, 'name', 'twitter:card')[0], 'summary_large_image');
    assert.equal(metaContent(html, 'name', 'description').length, 1);
  });

  test(`${name}: og:image absoluta e leve (WhatsApp)`, () => {
    const [image] = metaContent(html, 'property', 'og:image');
    assert.match(image, /^https:\/\/cademeubau\.com\.br\/og-compartilhar\.jpg$/);
    assert.equal(metaContent(html, 'name', 'twitter:image')[0], image);
    assert.equal(metaContent(html, 'property', 'og:image:width')[0], '1200');
    assert.equal(metaContent(html, 'property', 'og:image:height')[0], '630');
  });
}

test('public/og-compartilhar.jpg existe e pesa menos de 300 KB', () => {
  const { size } = statSync(join(root, 'public/og-compartilhar.jpg'));
  assert.ok(size > 0 && size < 300 * 1024, `tamanho ${size} bytes`);
});
