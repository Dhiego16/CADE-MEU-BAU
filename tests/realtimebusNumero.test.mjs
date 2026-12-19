import test from 'node:test';
import assert from 'node:assert/strict';

// Consulta por número do veículo (/api/realtimebus?numero=50101): retorna só
// aquele ônibus, ou { erro } — pensado para atalhos que não filtram a frota.

const FROTA_RMTC = {
  status: 'sucesso',
  onibus: [
    {
      Numero: 50101,
      Latitude: -16.72,
      Longitude: -49.08,
      Destino: { DestinoCurto: 'FLAMBOYANT' },
      Situacao: 'NoHorario',
      Acessivel: 1,
      Linha: { LinhaNumero: '983' },
    },
    {
      Numero: 40225,
      Latitude: -16.67,
      Longitude: -49.23,
      Destino: { DestinoCurto: 'T S CANEDO' },
      Situacao: 'Atrasado',
      Linha: { LinhaNumero: '328' },
    },
    {
      Numero: 99999,
      Latitude: 0,
      Longitude: 0,
      Destino: { DestinoCurto: 'GARAGEM' },
      Situacao: 'ForaServico',
      Linha: { LinhaNumero: '328' },
    },
  ],
};

// Importa o handler com cache interno zerado a cada teste.
async function loadHandler() {
  const mod = await import(`../api/realtimebus.js?t=${Date.now()}-${Math.random()}`);
  return mod.default;
}

function fakeRes() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function stubFetch(payload, ok = true, status = 200) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => ({ ok, status, json: async () => payload });
  return () => { globalThis.fetch = original; };
}

test('numero rodando: retorna só aquele ônibus', async () => {
  const restore = stubFetch(FROTA_RMTC);
  try {
    const handler = await loadHandler();
    const res = fakeRes();
    await handler({ query: { numero: '50101' } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, {
      numero: 50101,
      lat: -16.72,
      lng: -49.08,
      destino: 'FLAMBOYANT',
      status: 'NoHorario',
      acessivel: true,
      linha: '983',
      mensagem: 'Ônibus 50101, linha 983, sentido FLAMBOYANT.',
    });
  } finally { restore(); }
});

test('numero fora de serviço ou inexistente: 200 com mensagem de não disponível', async () => {
  const restore = stubFetch(FROTA_RMTC);
  try {
    const handler = await loadHandler();
    for (const numero of ['99999', '12345']) {
      const res = fakeRes();
      await handler({ query: { numero } }, res);
      // 200 de propósito: os Atalhos podem interromper num HTTP de erro
      // antes de ler o corpo, e a mensagem nunca seria falada.
      assert.equal(res.statusCode, 200);
      assert.deepEqual(res.body, {
        erro: 'Ônibus não disponível.',
        mensagem: `Ônibus ${numero} não disponível.`,
      });
    }
  } finally { restore(); }
});

test('frota vazia é queda da RMTC: mensagem de indisponível, não de ônibus', async () => {
  const restore = stubFetch({ status: 'sucesso', onibus: [] });
  try {
    const handler = await loadHandler();
    const res = fakeRes();
    await handler({ query: { numero: '50101' } }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, {
      erro: 'Tempo real indisponível no momento.',
      mensagem: 'Tempo real indisponível no momento.',
    });
  } finally { restore(); }
});

test('numero inválido: mensagem sem consultar a RMTC', async () => {
  let chamou = false;
  const original = globalThis.fetch;
  globalThis.fetch = async () => { chamou = true; throw new Error('não devia chamar'); };
  try {
    const handler = await loadHandler();
    const res = fakeRes();
    await handler({ query: { numero: 'abc' } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.mensagem, 'Não entendi o número do ônibus.');
    assert.equal(chamou, false);
  } finally { globalThis.fetch = original; }
});

test('consulta por linha continua retornando a lista', async () => {
  const restore = stubFetch(FROTA_RMTC);
  try {
    const handler = await loadHandler();
    const res = fakeRes();
    await handler({ query: { linha: '000' } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.length, 2); // fora de serviço filtrado, como antes
  } finally { restore(); }
});

test('numero ditado com ponto ou espaço é limpo no servidor', async () => {
  const restore = stubFetch(FROTA_RMTC);
  try {
    const handler = await loadHandler();
    for (const numero of ['50.101', '5 0 1 0 1']) {
      const res = fakeRes();
      await handler({ query: { numero } }, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.numero, 50101);
    }
  } finally { restore(); }
});

test('mensagem sem status, expande abreviação do destino', async () => {
  const restore = stubFetch(FROTA_RMTC);
  try {
    const handler = await loadHandler();
    const res = fakeRes();
    await handler({ query: { numero: '40225' } }, res);
    assert.equal(res.body.mensagem, 'Ônibus 40225, linha 328, sentido Terminal S CANEDO.');
  } finally { restore(); }
});
