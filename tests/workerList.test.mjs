import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { splitAlertKeys, brasiliaParts } from '../worker/cade-meu-bau-alerts.js';

// Lista única por execução do cron.
//
// Antes, o cron fazia 2 lists por execução (checkAlerts listava `alert:`
// e checkRecurringAlerts listava `ralert:`) — ~1.440 listas/dia com o
// cron a cada 2 min, acima do limite gratuito de 1.000 listas/dia do KV.
// Agora `scheduled` faz 1 list sem prefixo e separa as chaves por tipo
// no código (~720/dia). Os testes abaixo provam a contagem e que os dois
// tipos de alerta continuam disparando certo.

// --- splitAlertKeys: separação por prefixo ---

test('splitAlertKeys: separa uso único de recorrente e ignora o resto', () => {
  assert.deepEqual(
    splitAlertKeys([
      'alert:31700:283:1',
      'ralert:31700:328:2',
      'alert:08014:937:3',
      'outra-coisa',
      'alertx:31700:283:4',
    ]),
    {
      oneShot: ['alert:31700:283:1', 'alert:08014:937:3'],
      recurring: ['ralert:31700:328:2'],
    }
  );
});

test('splitAlertKeys: lista vazia ou só desconhecidas dá dois vazios', () => {
  assert.deepEqual(splitAlertKeys([]), { oneShot: [], recurring: [] });
  assert.deepEqual(splitAlertKeys(['foo', 'alert']), { oneShot: [], recurring: [] });
});

// --- scheduled end-to-end com KV e fetch falsos ---

const b64urlEncode = (bytes) => {
  let str = '';
  new Uint8Array(bytes).forEach((b) => { str += String.fromCharCode(b); });
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
};

// Gera uma chave privada VAPID válida (P-256, 32 bytes, componente `d`
// do JWK) para o teste.
async function makeVapidPrivateKey() {
  const kp = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']
  );
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return jwk.d;
}

function makeKv(entries) {
  const store = new Map(Object.entries(entries));
  const calls = { list: 0, get: [], put: [], delete: [] };
  return {
    calls,
    kv: {
      list: async () => {
        calls.list += 1;
        return { keys: [...store.keys()].map((name) => ({ name })) };
      },
      get: async (name, type) => {
        calls.get.push(name);
        const v = store.get(name);
        return type === 'json' ? (v ? JSON.parse(v) : null) : (v ?? null);
      },
      put: async (name, value) => {
        calls.put.push({ name, value: JSON.parse(value) });
        store.set(name, value);
      },
      delete: async (name) => {
        calls.delete.push(name);
        store.delete(name);
      },
    },
  };
}

function makeFetch(pontoByLine) {
  const pushes = [];
  const fetchFn = async (url, opts) => {
    const u = String(url);
    if (u.startsWith('https://cademeubau.vercel.app/api/ponto')) {
      const line = new URL(u).searchParams.get('linha');
      return {
        ok: true,
        status: 200,
        json: async () => ({ horarios: [{ proximo: pontoByLine[line] ?? 'SEM PREVISÃO' }] }),
      };
    }
    pushes.push(u);
    return { ok: true, status: 200 };
  };
  return { fetchFn, pushes };
}

const SUBSCRIPTION = {
  endpoint: 'https://push.example.com/push/teste',
  keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
};

test('scheduled: 1 list por execução dispara uso único e recorrente', async () => {
  const { calls, kv } = makeKv({
    'alert:31700:283:1': JSON.stringify({
      subscription: SUBSCRIPTION, stopId: '31700', lineNumber: '283', thresholdMinutes: 5,
    }),
    'ralert:31700:328:2': JSON.stringify({
      subscription: SUBSCRIPTION, stopId: '31700', lineNumber: '328', thresholdMinutes: 5,
      days: [0, 1, 2, 3, 4, 5, 6], lastFiredDay: null,
    }),
    'outra-chave': JSON.stringify({ qualquer: 'coisa' }),
  });
  const { fetchFn, pushes } = makeFetch({ 283: '5 min', 328: '4 min' });
  const realFetch = globalThis.fetch;
  globalThis.fetch = fetchFn;
  try {
    const env = {
      ALERTS_KV: kv,
      VAPID_PRIVATE_KEY: await makeVapidPrivateKey(),
      VAPID_PUBLIC_KEY: 'BLN7mZjxE4429i0hgQgz_8IkfAlswd7NSVfrB3OAIjolQ1U1tfMKNQFGl1fEf8OrqoudfaOkxj8ykcfrxId1yHk',
    };
    const ctx = { waitUntil(p) { this.p = p; } };
    await worker.scheduled({}, env, ctx);
    await ctx.p;

    // Uma única listagem, sem prefixo, para os dois tipos
    assert.equal(calls.list, 1, 'list() chamado exatamente 1 vez');
    // Chave desconhecida não é buscada nem processada
    assert.deepEqual(calls.get.sort(), ['alert:31700:283:1', 'ralert:31700:328:2']);
    // Os dois pushes foram enviados
    assert.equal(pushes.length, 2);
    // Uso único: push aceito (2xx) apaga a chave
    assert.deepEqual(calls.delete, ['alert:31700:283:1']);
    // Recorrente: grava lastFiredDay (hoje, em Brasília) e mantém a chave
    assert.equal(calls.put.length, 1);
    assert.equal(calls.put[0].name, 'ralert:31700:328:2');
    assert.equal(calls.put[0].value.lastFiredDay, brasiliaParts().date);
    assert.equal(calls.put[0].value.stopId, '31700');
    assert.equal(calls.put[0].value.lineNumber, '328');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('scheduled: KV vazio não chama fetch nenhum', async () => {
  const { calls, kv } = makeKv({});
  let fetchCalls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { fetchCalls += 1; return { ok: true, status: 200, json: async () => ({}) }; };
  try {
    const env = { ALERTS_KV: kv, VAPID_PRIVATE_KEY: 'x', VAPID_PUBLIC_KEY: 'y' };
    const ctx = { waitUntil(p) { this.p = p; } };
    await worker.scheduled({}, env, ctx);
    await ctx.p;
    assert.equal(calls.list, 1);
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('scheduled: ônibus longe do limiar não dispara nem apaga', async () => {
  const { calls, kv } = makeKv({
    'alert:31700:283:1': JSON.stringify({
      subscription: SUBSCRIPTION, stopId: '31700', lineNumber: '283', thresholdMinutes: 5,
    }),
    'ralert:31700:328:2': JSON.stringify({
      subscription: SUBSCRIPTION, stopId: '31700', lineNumber: '328', thresholdMinutes: 5,
      days: [0, 1, 2, 3, 4, 5, 6], lastFiredDay: null,
    }),
  });
  const { fetchFn, pushes } = makeFetch({ 283: '20 min', 328: '18 min' });
  const realFetch = globalThis.fetch;
  globalThis.fetch = fetchFn;
  try {
    const env = {
      ALERTS_KV: kv,
      VAPID_PRIVATE_KEY: await makeVapidPrivateKey(),
      VAPID_PUBLIC_KEY: 'BLN7mZjxE4429i0hgQgz_8IkfAlswd7NSVfrB3OAIjolQ1U1tfMKNQFGl1fEf8OrqoudfaOkxj8ykcfrxId1yHk',
    };
    const ctx = { waitUntil(p) { this.p = p; } };
    await worker.scheduled({}, env, ctx);
    await ctx.p;
    assert.equal(calls.list, 1);
    assert.equal(pushes.length, 0);
    assert.deepEqual(calls.delete, []);
    assert.deepEqual(calls.put, []);
  } finally {
    globalThis.fetch = realFetch;
  }
});
