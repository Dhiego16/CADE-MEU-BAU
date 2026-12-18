import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Busca fora do horário de operação (sem ônibus agora, ponto sem linhas,
// não encontrado) também é busca e tem que contar nas estatísticas.
// Antes o evento só saía dentro do bloco de sucesso (lines.length > 0),
// e pesquisar de madrugada nunca aparecia no Admin.
test('evento search não fica preso ao bloco de sucesso da busca', () => {
  const hook = readFileSync(new URL('../hooks/useBusSearch.ts', import.meta.url), 'utf8');
  const track = hook.indexOf("trackEvent('search'");
  const sucesso = hook.indexOf('if (lines.length > 0 && !error)');
  assert.ok(track > -1 && sucesso > -1);
  assert.ok(track < sucesso, 'trackEvent(search) precisa vir antes/fora do bloco de sucesso');
  assert.equal(hook.split("trackEvent('search'").length - 1, 1); // uma vez só, sem duplicar
});

// Beacon de saída com application/json dispara preflight CORS que pode ser
// cancelado ao fechar a aba, perdendo o lote. text/plain é requisição
// simples e o servidor faz o parse do corpo como texto.
test('beacon de eventos usa text/plain e lote curto', () => {
  const analytics = readFileSync(new URL('../utils/analytics.ts', import.meta.url), 'utf8');
  assert.match(analytics, /sendBeacon\(ENDPOINT, new Blob\(\[body\], \{ type: 'text\/plain/);
  assert.doesNotMatch(analytics, /sendBeacon\([^)]*application\/json/);
  const flush = analytics.match(/const FLUSH_MS = ([\d_]+);/);
  assert.ok(flush && Number(flush[1].replaceAll('_', '')) <= 5000);
});
