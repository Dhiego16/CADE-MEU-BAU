// Integridade do pontos.json: ids únicos com 5 dígitos, coordenadas válidas
// dentro da Grande Goiânia e nomes presentes. Pegue regressões de merge
// (duplicata, código malformado, coordenada fora da região).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { REGIAO } from '../api/_osmPontos.js';

const pontos = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'pontos.json'), 'utf-8'));

test('pontos.json é um array não vazio', () => {
  assert.ok(Array.isArray(pontos));
  assert.ok(pontos.length > 300, `esperava mais de 300 pontos, veio ${pontos.length}`);
});

test('toda entrada tem id de 5 dígitos, coordenadas válidas na região e nome', () => {
  for (const p of pontos) {
    assert.equal(typeof p.id, 'string', `id não é string: ${JSON.stringify(p)}`);
    assert.match(p.id, /^\d{5}$/, `id fora do formato: ${p.id}`);
    assert.ok(Number.isFinite(p.lat) && p.lat >= REGIAO.latMin && p.lat <= REGIAO.latMax, `lat inválida: ${p.id} ${p.lat}`);
    assert.ok(Number.isFinite(p.lng) && p.lng >= REGIAO.lngMin && p.lng <= REGIAO.lngMax, `lng inválida: ${p.id} ${p.lng}`);
    assert.equal(typeof p.nome, 'string');
    assert.ok(p.nome.trim().length > 0, `nome vazio: ${p.id}`);
  }
});

test('ids são únicos (sem duplicata)', () => {
  const ids = pontos.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'ids duplicados em pontos.json');
});
