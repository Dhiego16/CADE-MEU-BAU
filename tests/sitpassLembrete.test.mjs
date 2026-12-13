import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SITPASS_LEMBRETE_BUSCA_KEY,
  mostrarLembreteSitpassBusca,
} from '../utils/sitpassLembrete.ts';

const base = {
  temResultados: true,
  dispensado: false,
  conectadoPortal: false,
  temCartaoSalvo: false,
};

test('mostra com resultados, sem dispensa, sem cartão salvo e sem conexão', () => {
  assert.equal(mostrarLembreteSitpassBusca(base), true);
});

test('não mostra sem resultados (fora de horário / busca vazia)', () => {
  assert.equal(mostrarLembreteSitpassBusca({ ...base, temResultados: false }), false);
});

test('não mostra depois de dispensado no X', () => {
  assert.equal(mostrarLembreteSitpassBusca({ ...base, dispensado: true }), false);
});

test('não mostra pra quem já conectou no Portal do Bilhete Único', () => {
  assert.equal(mostrarLembreteSitpassBusca({ ...base, conectadoPortal: true }), false);
});

test('não mostra pra quem já tem cartão salvo/favorito no app', () => {
  assert.equal(mostrarLembreteSitpassBusca({ ...base, temCartaoSalvo: true }), false);
});

test('cartão salvo esconde mesmo sem conexão com o portal', () => {
  assert.equal(
    mostrarLembreteSitpassBusca({
      temResultados: true,
      dispensado: false,
      conectadoPortal: false,
      temCartaoSalvo: true,
    }),
    false,
  );
});

test('chave da dispensa é versionada', () => {
  assert.equal(SITPASS_LEMBRETE_BUSCA_KEY, 'cade_sitpass_lembrete_busca_v1');
});
