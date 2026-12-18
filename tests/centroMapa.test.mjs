import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { escolherCentroMapa, CENTRO_PADRAO, chaveAvisoPontoNaoCadastrado } from '../utils/centroMapa.ts';

const ponto = { lat: -16.7335, lng: -49.0849 };
const usuario = { lat: -16.6973, lng: -49.1015 };

test('ponto cadastrado centra no ponto', () => {
  assert.deepEqual(escolherCentroMapa(ponto, usuario), { ...ponto, origem: 'ponto', zoom: 15 });
});

test('ponto não cadastrado com GPS centra no usuário', () => {
  assert.deepEqual(escolherCentroMapa(null, usuario), { ...usuario, origem: 'usuario', zoom: 15 });
  assert.deepEqual(escolherCentroMapa(undefined, usuario), { ...usuario, origem: 'usuario', zoom: 15 });
});

test('ponto não cadastrado sem GPS cai no centro padrão de Senador Canedo', () => {
  assert.deepEqual(escolherCentroMapa(null, null), { ...CENTRO_PADRAO, origem: 'padrao', zoom: 13 });
});

test('coordenada inválida é ignorada', () => {
  assert.equal(escolherCentroMapa({ lat: NaN, lng: 0 }, usuario).origem, 'usuario');
  assert.equal(escolherCentroMapa(null, { lat: 0, lng: 0 }).origem, 'padrao');
});

test('chave do aviso é por ponto, normalizada', () => {
  assert.equal(chaveAvisoPontoNaoCadastrado('123'), chaveAvisoPontoNaoCadastrado('00123'));
  assert.notEqual(chaveAvisoPontoNaoCadastrado('123'), chaveAvisoPontoNaoCadastrado('124'));
});

test('MiniMap avisa ponto não cadastrado com opção de sugerir, sem popup do navegador', () => {
  const mini = readFileSync(new URL('../components/MiniMap.tsx', import.meta.url), 'utf8');
  assert.match(mini, /ainda não está cadastrado no app/);
  assert.match(mini, /SugerirPonto/);
  assert.match(mini, /numeroInicial=\{stopId\}/);
  assert.match(mini, /sessionStorage/);
  assert.doesNotMatch(mini, /window\.(alert|confirm)/);
});

test('App marca ponto conhecido/desconhecido na busca de coordenadas', () => {
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.match(app, /conhecido: true/);
  assert.match(app, /conhecido: false/);
});

test('busca convida a cadastrar ponto pesquisado fora da base, sem insistir na sessão', () => {
  const busca = readFileSync(new URL('../components/tabs/SearchTab.tsx', import.meta.url), 'utf8');
  assert.match(busca, /ainda não está cadastrado no app/);
  assert.match(busca, /numeroInicial=\{pontoBuscadoId\}/);
  assert.match(busca, /conhecido === false/);
  assert.match(busca, /chaveAvisoPontoNaoCadastrado\(pontoBuscadoId\)/);
  assert.match(busca, /sessionStorage\.setItem/);
  assert.doesNotMatch(busca, /window\.(alert|confirm)/);
});
