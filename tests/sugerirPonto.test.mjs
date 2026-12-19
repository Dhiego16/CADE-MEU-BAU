// "Sugerir um ponto": validação no app (utils/sugerirPonto.ts) e a
// repetição dela no Worker (worker/cade-meu-bau-alerts.js). A referência
// é texto livre de estranhos (dado hostil): tem que sair limpa de
// marcação/aspas/controle e limitada a 80 caracteres nos dois lados.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dentroDaRegiao,
  enviarSugestao,
  limparReferencia,
  normalizarNumeroPonto,
  validarSugestao,
} from '../utils/sugerirPonto.ts';
import worker, {
  metadataSugestao,
  validarSugestaoPonto,
} from '../worker/cade-meu-bau-alerts.js';

const IDS = new Set(['31700', '01401']);
const COORDS_OK = { lat: -16.7336, lng: -49.0849 }; // Senador Canedo

test('número: 4-5 dígitos, normalizado para 5', () => {
  assert.equal(normalizarNumeroPonto('31700'), '31700');
  assert.equal(normalizarNumeroPonto('1401'), '01401');
  assert.equal(normalizarNumeroPonto(' 31700 '), '31700');
  assert.equal(normalizarNumeroPonto('317'), null);
  assert.equal(normalizarNumeroPonto('317000'), null);
  assert.equal(normalizarNumeroPonto('3170a'), null);
  assert.equal(normalizarNumeroPonto(''), null);
  assert.equal(normalizarNumeroPonto(null), null);
});

test('bbox: só dentro da Grande Goiânia', () => {
  assert.equal(dentroDaRegiao(COORDS_OK.lat, COORDS_OK.lng), true);
  assert.equal(dentroDaRegiao(-23.55, -46.63), false); // São Paulo
  assert.equal(dentroDaRegiao(NaN, COORDS_OK.lng), false);
  assert.equal(dentroDaRegiao('-16.73', COORDS_OK.lng), false);
  assert.equal(dentroDaRegiao(undefined, undefined), false);
});

test('referência hostil sai limpa e limitada a 80 caracteres', () => {
  const hostil = '<script>alert(1)</script> "rua" \'x\' & \\ \u0000\u001f fim';
  const limpa = limparReferencia(hostil);
  assert.ok(!/[<>"'`&\\\u0000-\u001f]/.test(limpa), `sobrou marcação: ${limpa}`);
  assert.equal(limparReferencia('a'.repeat(200)).length, 80);
  assert.equal(limparReferencia('  Av.   Dom Emanuel  '), 'Av. Dom Emanuel');
  assert.equal(limparReferencia(null), '');
});

test('sugestão válida passa com dados normalizados', () => {
  const r = validarSugestao(
    { numero: '9999', ...COORDS_OK, referencia: 'Rua 5, esquina' },
    IDS,
  );
  assert.equal(r.ok, true);
  assert.deepEqual(r.dados, {
    numero: '09999', lat: COORDS_OK.lat, lng: COORDS_OK.lng, referencia: 'Rua 5, esquina',
  });
});

test('duplicata (ponto já na base) é bloqueada, inclusive com 4 dígitos', () => {
  const r1 = validarSugestao({ numero: '31700', ...COORDS_OK }, IDS);
  assert.equal(r1.ok, false);
  assert.match(r1.erro, /já está no app/);
  const r2 = validarSugestao({ numero: '1401', ...COORDS_OK }, IDS);
  assert.equal(r2.ok, false);
});

test('número inválido e coordenada fora da região são bloqueados', () => {
  assert.equal(validarSugestao({ numero: 'abc', ...COORDS_OK }, IDS).ok, false);
  assert.equal(validarSugestao({ numero: '99999', lat: 0, lng: 0 }, IDS).ok, false);
  assert.equal(validarSugestao({ numero: '99999' }, IDS).ok, false);
});

test('enviarSugestao: sucesso, erro do servidor e sem rede', async () => {
  const dados = { numero: '09999', ...COORDS_OK, referencia: '' };
  const ok = await enviarSugestao(dados, async () => ({
    ok: true, json: async () => ({ ok: true }),
  }));
  assert.equal(ok.ok, true);

  const recusado = await enviarSugestao(dados, async () => ({
    ok: false, status: 429, json: async () => ({ erro: 'Muitas sugestões seguidas.' }),
  }));
  assert.equal(recusado.ok, false);
  assert.match(recusado.erro, /Muitas sugestões/);

  const semRede = await enviarSugestao(dados, async () => { throw new Error('offline'); });
  assert.equal(semRede.ok, false);
});

test('Worker repete a validação: número, bbox e referência hostil', () => {
  const ok = validarSugestaoPonto({
    numero: '9999', ...COORDS_OK, referencia: '<img src=x onerror=alert(1)>Rua 5',
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.dados.numero, '09999');
  assert.ok(!/[<>"'`&\\]/.test(ok.dados.referencia));
  assert.ok(ok.dados.referencia.length <= 80);

  assert.equal(validarSugestaoPonto({ numero: '31a00', ...COORDS_OK }).ok, false);
  assert.equal(validarSugestaoPonto({ numero: '99999', lat: -23.55, lng: -46.63 }).ok, false);
  assert.equal(validarSugestaoPonto(null).ok, false);
  assert.equal(validarSugestaoPonto({ numero: '99999', lat: 'x', lng: COORDS_OK.lng }).ok, false);
});

test('Worker: /sugerir-ponto aceita app e sandbox (proteção é validação + limite + moderação)', async () => {
  // Inclusive "null" (iframe sandbox do Admin) e origem qualquer: quem
  // barra spam é a validação de número/bbox, o limite de 5/h por IP e
  // a moderação manual. Corpo inválido prova que passou do CORS e caiu
  // na validação, sem enfileirar nada.
  const kv = {
    get: async () => null,
    put: async () => { throw new Error('não devia gravar'); },
  };
  for (const origin of ['https://cademeubau.com.br', 'null']) {
    const res = await worker.fetch(new Request('https://worker.example/sugerir-ponto', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ numero: 'x' }),
    }), { ALERTS_KV: kv });
    assert.equal(res.status, 400, origin);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'),
      origin === 'null' ? '*' : origin);
  }
});

test('Worker admin: listagem usa metadata da chave, sem KV.get por sugestão', async () => {
  const dados = { numero: '30417', lat: -16.7659, lng: -49.34921, referencia: 'Terminal', criadoEm: '2026-12-17T23:00:00.000Z' };
  assert.deepEqual(metadataSugestao(dados), dados);
  let gets = 0;
  const kv = {
    list: async ({ prefix }) => ({
      list_complete: true,
      keys: prefix === 'sugestao:'
        ? Array.from({ length: 80 }, (_, i) => ({ name: `sugestao:${i}:a`, metadata: dados }))
        : [],
    }),
    get: async () => { gets += 1; return null; },
    put: async () => {},
  };
  const res = await worker.fetch(new Request('https://worker.example/admin/sugestoes', {
    headers: { 'X-Admin-Pin': 'pin-de-teste' },
  }), { ALERTS_KV: kv, ADMIN_PIN: 'pin-de-teste' });
  assert.equal(res.status, 200);
  const corpo = await res.json();
  assert.equal(corpo.sugestoes.length, 80);
  assert.equal(corpo.truncado, false);
  // Rate limit do PIN + versão das sugestões; nenhum get por sugestão.
  assert.equal(gets, 2);
});

test('Worker admin: PIN confere só exato e nome do ponto aprovado', async () => {
  const { pinConfere, nomePontoAprovado } = await import('../worker/cade-meu-bau-alerts.js');
  assert.equal(pinConfere('12345678', '12345678'), true);
  assert.equal(pinConfere('12345679', '12345678'), false);
  assert.equal(pinConfere('1234567', '12345678'), false);
  assert.equal(pinConfere('', '12345678'), false);
  assert.equal(pinConfere(null, '12345678'), false);
  assert.equal(pinConfere('12345678', ''), false);
  assert.equal(nomePontoAprovado({ numero: '30417', referencia: 'Terminal Garavelo' }), 'Terminal Garavelo (30417)');
  assert.equal(nomePontoAprovado({ numero: '30417', referencia: '' }), 'Ponto 30417');
});

test('Worker CORS: origem de fora não é ecoada em sugerir-ponto nem admin', async () => {
  const kv = { get: async () => null, put: async () => {} };
  const env = { ALERTS_KV: kv, ADMIN_PIN: 'pin-de-teste' };
  // Preflight de site qualquer: sem Access-Control-Allow-Origin.
  for (const rota of ['/sugerir-ponto', '/admin/sugestoes']) {
    const res = await worker.fetch(new Request(`https://worker.example${rota}`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://site-qualquer.com', 'Access-Control-Request-Method': 'POST' },
    }), env);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), null, rota);
  }
  // Admin: origem permitida é ecoada; PIN continua exigido (401 sem ele).
  const pre = await worker.fetch(new Request('https://worker.example/admin/sugestoes', {
    method: 'OPTIONS',
    headers: { Origin: 'https://admin.cademeubau.com.br', 'Access-Control-Request-Method': 'GET' },
  }), env);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://admin.cademeubau.com.br');
  assert.match(pre.headers.get('Access-Control-Allow-Headers'), /X-Admin-Pin/);
  const semPin = await worker.fetch(new Request('https://worker.example/admin/sugestoes', {
    headers: { Origin: 'https://admin.cademeubau.com.br' },
  }), env);
  assert.equal(semPin.status, 401);
  assert.equal(semPin.headers.get('Access-Control-Allow-Origin'), 'https://admin.cademeubau.com.br');
  // Sugerir: app e admin ecoados.
  for (const origin of ['https://cademeubau.com.br', 'https://admin.cademeubau.com.br']) {
    const res = await worker.fetch(new Request('https://worker.example/sugerir-ponto', {
      method: 'OPTIONS', headers: { Origin: origin },
    }), env);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), origin);
  }
});
