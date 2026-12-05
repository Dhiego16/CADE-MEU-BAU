import test from 'node:test';
import assert from 'node:assert/strict';
import { mapPontoResponse } from '../utils/mapPontoResponse.ts';

// A RMTC devolve a mesma tabela vazia para ponto inexistente e para ponto
// válido sem ônibus no momento, então vazio nunca é "ponto não encontrado".

test('horários presentes: sem erro', () => {
  assert.deepEqual(mapPontoResponse({ horarios: [{ linha: '327' }] }, ''), {});
});

test('lista vazia sem aviso e sem filtro: sem ônibus agora', () => {
  assert.deepEqual(mapPontoResponse({ horarios: [] }, ''), { error: 'no_buses' });
});

test('lista vazia com filtro de linha: linha não opera aqui', () => {
  assert.deepEqual(mapPontoResponse({ horarios: [] }, '327'), { error: 'no_lines' });
});

test('lista vazia com aviso de layout desconhecido: layout desconhecido', () => {
  assert.deepEqual(
    mapPontoResponse({ horarios: [], aviso: 'layout_desconhecido' }, ''),
    { error: 'layout_unknown', layoutUnknown: true },
  );
});

test('aviso de layout desconhecido vence o filtro de linha', () => {
  assert.deepEqual(
    mapPontoResponse({ horarios: [], aviso: 'layout_desconhecido' }, '327'),
    { error: 'layout_unknown', layoutUnknown: true },
  );
});

test('resposta sem a lista de horários: layout desconhecido', () => {
  assert.deepEqual(mapPontoResponse({}, ''), { error: 'layout_unknown', layoutUnknown: true });
  assert.deepEqual(mapPontoResponse(null, ''), { error: 'layout_unknown', layoutUnknown: true });
  assert.deepEqual(
    mapPontoResponse({ horarios: 'não é uma lista' }, ''),
    { error: 'layout_unknown', layoutUnknown: true },
  );
});
