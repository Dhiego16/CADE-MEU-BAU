import test from 'node:test';
import assert from 'node:assert/strict';
import { mensagemHorarios } from '../api/ponto.js';

// Campo `mensagem` de /api/ponto: frase pronta pra Siri falar no atalho
// "horário do ônibus" (linha + ponto ditados, sem montar frase no atalho).

test('linha específica: próximo e seguinte falados', () => {
  const msg = mensagemHorarios(
    [{ linha: '328', destino: 'JD FLAMBOYANT', proximo: '12', seguinte: '34' }],
    '328',
  );
  assert.equal(msg, 'Linha 328, sentido Jardim FLAMBOYANT: próximo em 12 minutos, o seguinte em 34 minutos.');
});

test('dois sentidos da mesma linha: fala os dois', () => {
  const msg = mensagemHorarios(
    [
      { linha: '283', destino: 'FLAMBOYANT', proximo: '15', seguinte: '31Aprox.' },
      { linha: '283', destino: 'T BIBLIA', proximo: '3', seguinte: '---' },
    ],
    '283',
  );
  assert.equal(
    msg,
    'Linha 283, sentido FLAMBOYANT: próximo em 15 minutos, o seguinte em aproximadamente 31 minutos. ' +
    'Linha 283, sentido Terminal BIBLIA: próximo em 3 minutos.',
  );
});

test('chegando agora e 1 minuto no singular', () => {
  assert.equal(
    mensagemHorarios([{ linha: '983', destino: 'FLAMBOYANT', proximo: 'AGORA', seguinte: '1' }], '983'),
    'Linha 983, sentido FLAMBOYANT: próximo chegando agora, o seguinte em 1 minuto.',
  );
});

test('horário de tabela é falado como relógio', () => {
  assert.equal(
    mensagemHorarios([{ linha: '020', destino: 'T PRACA A', proximo: '12:30', seguinte: '---' }], '020'),
    'Linha 020, sentido Terminal PRACA A: próximo às 12:30.',
  );
});

test('sem previsão: mensagem clara com e sem filtro de linha', () => {
  assert.equal(mensagemHorarios([], '328'), 'Sem previsão pra linha 328 nesse ponto agora.');
  assert.equal(mensagemHorarios([], null), 'Sem previsão de ônibus nesse ponto agora.');
});

test('sem filtro: os três próximos, ordenados pelo mais perto', () => {
  const msg = mensagemHorarios(
    [
      { linha: '081', destino: 'CALDAZINHA', proximo: '41', seguinte: '---' },
      { linha: '342', destino: 'MORUMBI', proximo: '3', seguinte: '---' },
      { linha: '983', destino: 'FLAMBOYANT', proximo: '6', seguinte: '20' },
      { linha: '335', destino: 'ECO ARAGUAIA', proximo: '10', seguinte: '16' },
    ],
    null,
  );
  assert.equal(
    msg,
    'Próximos ônibus nesse ponto: Linha 342, sentido MORUMBI: próximo em 3 minutos; ' +
    'Linha 983, sentido FLAMBOYANT: próximo em 6 minutos, o seguinte em 20 minutos; ' +
    'Linha 335, sentido ECO ARAGUAIA: próximo em 10 minutos, o seguinte em 16 minutos.',
  );
});

// Handler com fetch stubado: HTML mínimo no formato que o parser conhece.
const HTML_RMTC = `
<table class="horariosRmtc">
  <tr class="linha"><td>328</td><td>JD FLAMBOYANT</td><td>12</td><td>34</td></tr>
  <tr class="linha"><td>983</td><td>FLAMBOYANT</td><td>6</td><td>20</td></tr>
</table>`;

function fakeRes() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end() { return this; },
  };
}

test('handler: ponto com ponto/espaço é limpo e resposta traz mensagem', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => HTML_RMTC });
  try {
    const { default: handler } = await import(`../api/ponto.js?t=${Date.now()}-${Math.random()}`);
    const res = fakeRes();
    await handler({ method: 'GET', query: { ponto: '31.700', linha: '328' } }, res);
    assert.equal(res.body.ponto, '31700');
    assert.equal(res.body.horarios.length, 1);
    assert.equal(
      res.body.mensagem,
      'Linha 328, sentido Jardim FLAMBOYANT: próximo em 12 minutos, o seguinte em 34 minutos.',
    );
  } finally { globalThis.fetch = original; }
});
