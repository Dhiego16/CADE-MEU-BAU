import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRAFO_INFO,
  distanciaMetros,
  estimarCaminhadaMin,
  estimarTrajetoMin,
  formatarLinha,
  getPonto,
  linhasNoPonto,
  parseMinutos,
  planejarRota,
  pontoMaisProximo,
  trajetoMapa,
} from '../utils/planejador.ts';

// Grafo sintético pequeno (A -100-> B -200-> C; D isolado).
const PONTOS_TESTE = new Map([
  ['A', { id: 'A', lat: -16.7, lng: -49.1, nome: 'Ponto A' }],
  ['B', { id: 'B', lat: -16.71, lng: -49.1, nome: 'Ponto B' }],
  ['C', { id: 'C', lat: -16.72, lng: -49.1, nome: 'Ponto C' }],
  ['D', { id: 'D', lat: -16.7, lng: -49.05, nome: 'Ponto D' }],
]);

const GRAFO_TESTE = {
  geradoEm: '2026-12-06T00:00:00.000Z',
  totalPontos: 4,
  pontosComLinhas: 3,
  totalLinhas: 2,
  porPonto: {
    A: [{ linha: '100', destino: 'CENTRO' }],
    B: [
      { linha: '100', destino: 'CENTRO' },
      { linha: '200', destino: 'BAIRRO' },
    ],
    C: [{ linha: '200', destino: 'BAIRRO' }],
    D: [],
  },
  porLinha: {
    '100': ['A', 'B'],
    '200': ['B', 'C'],
  },
};

const base = { grafo: GRAFO_TESTE, pontos: PONTOS_TESTE };

test('distanciaMetros: mesmo ponto é zero e 0,01° de latitude ~1,1 km', () => {
  assert.equal(distanciaMetros(-16.7, -49.1, -16.7, -49.1), 0);
  const d = distanciaMetros(-16.7, -49.1, -16.71, -49.1);
  assert.ok(d > 1100 && d < 1120, `esperava ~1112 m, veio ${d}`);
});

test('estimarCaminhadaMin: 800 m a 80 m/min são 10 min, mínimo 1', () => {
  assert.equal(estimarCaminhadaMin(800), 10);
  assert.equal(estimarCaminhadaMin(0), 1);
});

test('estimarTrajetoMin: cresce com a distância e é no mínimo 1', () => {
  assert.equal(estimarTrajetoMin(0), 1);
  assert.ok(estimarTrajetoMin(10000) > estimarTrajetoMin(1000));
});

test('parseMinutos: entende os formatos da RMTC', () => {
  assert.equal(parseMinutos('52'), 52);
  assert.equal(parseMinutos('2Aprox.'), 2);
  assert.equal(parseMinutos('52Aprox.'), 52);
  assert.equal(parseMinutos('Agora'), 0);
  assert.equal(parseMinutos('---'), null);
  assert.equal(parseMinutos('SEM PREVISÃO'), null);
  assert.equal(parseMinutos(''), null);
  assert.equal(parseMinutos(), null);
});

test('formatarLinha: 1 dígito vira NSn, resto não muda', () => {
  assert.equal(formatarLinha('1'), 'NS1');
  assert.equal(formatarLinha('327'), '327');
  assert.equal(formatarLinha('081'), '081');
});

test('planejarRota: direta quando a mesma linha serve origem e destino', () => {
  const rotas = planejarRota('A', 'B', base);
  assert.equal(rotas.length, 1);
  assert.equal(rotas[0].tipo, 'direta');
  assert.deepEqual(rotas[0].linhas, ['100']);
  assert.equal(rotas[0].baldeacao, null);
  assert.equal(rotas[0].trocaMin, 0);
});

test('planejarRota: baldeação no ponto em comum, com as duas linhas', () => {
  const rotas = planejarRota('A', 'C', base);
  assert.equal(rotas.length, 1);
  assert.equal(rotas[0].tipo, 'baldeacao');
  assert.deepEqual(rotas[0].linhas, ['100', '200']);
  assert.equal(rotas[0].baldeacao?.id, 'B');
  assert.equal(rotas[0].trocaMin, 5);
  assert.ok(rotas[0].totalMin > rotas[0].trajetoMin);
});

test('planejarRota: origem igual ao destino não tem rota', () => {
  assert.deepEqual(planejarRota('A', 'A', base), []);
});

test('planejarRota: ponto desconhecido ou sem linhas não tem rota', () => {
  assert.deepEqual(planejarRota('A', 'ZZZ', base), []);
  assert.deepEqual(planejarRota('A', 'D', base), []);
});

test('planejarRota: com a posição do usuário, soma a caminhada até o embarque', () => {
  const semUsuario = planejarRota('A', 'B', base);
  const comUsuario = planejarRota('A', 'B', {
    ...base,
    usuario: { lat: -16.69, lng: -49.1 }, // ~1,1 km ao norte de A
  });
  assert.equal(comUsuario.length, 1);
  assert.ok(comUsuario[0].caminhadaMin >= 10);
  assert.ok(comUsuario[0].totalMin > semUsuario[0].totalMin);
});

test('planejarRota: direta vem antes da baldeação no ranking', () => {
  // B -> C é direta (200); A -> C é baldeação. B -> C deve ser mais rápida.
  const direta = planejarRota('B', 'C', base);
  const baldeacao = planejarRota('A', 'C', base);
  assert.equal(direta[0].tipo, 'direta');
  assert.ok(direta[0].totalMin < baldeacao[0].totalMin);
});

test('pontoMaisProximo: acha o mais perto e respeita o limite', () => {
  assert.equal(pontoMaisProximo(-16.7005, -49.1, 2000, PONTOS_TESTE)?.id, 'A');
  assert.equal(pontoMaisProximo(-16.0, -49.1, 2000, PONTOS_TESTE), null);
});

test('grafo real: levantamento presente, com linhas e o ponto 31700', () => {
  assert.ok(GRAFO_INFO.totalLinhas >= 10, `linhas: ${GRAFO_INFO.totalLinhas}`);
  assert.ok(GRAFO_INFO.pontosComLinhas > 200, `pontos: ${GRAFO_INFO.pontosComLinhas}`);
  assert.ok(getPonto('31700'), 'ponto 31700 existe no pontos.json');
  assert.ok(linhasNoPonto('31700').length > 0, '31700 tem linhas no grafo');
});

test('trajetoMapa: direta tem embarque e desembarque e uma perna de ônibus', () => {
  const [direta] = planejarRota('A', 'B', base);
  const { pontos, pernas } = trajetoMapa(direta);
  assert.deepEqual(pontos.map((p) => p.papel), ['embarque', 'desembarque']);
  assert.deepEqual(pontos.map((p) => p.id), ['A', 'B']);
  assert.equal(pernas.length, 1);
  assert.equal(pernas[0].tipo, 'onibus');
  assert.deepEqual(pernas[0].de, [PONTOS_TESTE.get('A').lat, PONTOS_TESTE.get('A').lng]);
  assert.deepEqual(pernas[0].para, [PONTOS_TESTE.get('B').lat, PONTOS_TESTE.get('B').lng]);
});

test('trajetoMapa: baldeação tem os 3 pontos e duas pernas de ônibus', () => {
  const [rota] = planejarRota('A', 'C', base);
  const { pontos, pernas } = trajetoMapa(rota);
  assert.deepEqual(pontos.map((p) => p.papel), ['embarque', 'baldeacao', 'desembarque']);
  assert.deepEqual(pontos.map((p) => p.id), ['A', 'B', 'C']);
  assert.equal(pernas.length, 2);
  assert.ok(pernas.every((p) => p.tipo === 'onibus'));
  assert.deepEqual(pernas[0].para, pernas[1].de, 'a 2ª perna começa onde a 1ª termina');
});

test('trajetoMapa: com usuário e caminhada, inclui "você" e a perna a pé primeiro', () => {
  const usuario = { lat: -16.69, lng: -49.1 };
  const [rota] = planejarRota('A', 'B', { ...base, usuario });
  assert.ok(rota.caminhadaMin > 0);
  const { pontos, pernas } = trajetoMapa(rota, usuario);
  assert.equal(pontos[0].papel, 'voce');
  assert.equal(pontos[0].id, null);
  assert.equal(pernas[0].tipo, 'ape');
  assert.deepEqual(pernas[0].de, [usuario.lat, usuario.lng]);
  assert.deepEqual(pernas[0].para, [PONTOS_TESTE.get('A').lat, PONTOS_TESTE.get('A').lng]);
});

test('trajetoMapa: sem caminhada, não inclui "você" mesmo com usuário', () => {
  const [rota] = planejarRota('A', 'B', base);
  assert.equal(rota.caminhadaMin, 0);
  const { pontos } = trajetoMapa(rota, { lat: -16.7, lng: -49.1 });
  assert.ok(!pontos.some((p) => p.papel === 'voce'));
});
