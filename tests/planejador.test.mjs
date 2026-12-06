import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRAFO_INFO,
  distanciaMetros,
  diversificarOpcoes,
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

// ── Diversificação das opções ──────────────────────────────────────────────

const opcaoTeste = (baldeacaoId, totalMin, tipo = 'baldeacao') => ({
  tipo,
  linhas: tipo === 'direta' ? ['100'] : ['100', '200'],
  embarque: PONTOS_TESTE.get('A'),
  baldeacao: baldeacaoId ? PONTOS_TESTE.get(baldeacaoId) : null,
  desembarque: PONTOS_TESTE.get('C'),
  caminhadaMin: 0,
  trajetoMin: totalMin,
  trocaMin: tipo === 'direta' ? 0 : 5,
  totalMin,
});

test('diversificarOpcoes: no máximo 2 por ponto de baldeação', () => {
  const lista = [
    opcaoTeste('B', 10), opcaoTeste('B', 11), opcaoTeste('B', 12), opcaoTeste('B', 13),
    opcaoTeste('C', 20), opcaoTeste('C', 21), opcaoTeste('D', 30),
  ];
  const r = diversificarOpcoes(lista);
  assert.equal(r.length, 5);
  assert.deepEqual(r.map((o) => o.totalMin), [10, 11, 20, 21, 30]);
  assert.deepEqual(r.map((o) => o.baldeacao?.id), ['B', 'B', 'C', 'C', 'D']);
});

test('diversificarOpcoes: completa com as repetidas quando não há alternativa', () => {
  const lista = [opcaoTeste('B', 10), opcaoTeste('B', 11), opcaoTeste('B', 12), opcaoTeste('B', 13)];
  const r = diversificarOpcoes(lista);
  assert.equal(r.length, 4);
  assert.deepEqual(r.map((o) => o.totalMin), [10, 11, 12, 13]);
});

test('diversificarOpcoes: diretas não entram no limite de ponto de troca', () => {
  const lista = [
    opcaoTeste(null, 5, 'direta'), opcaoTeste(null, 6, 'direta'), opcaoTeste(null, 7, 'direta'),
    opcaoTeste('B', 10), opcaoTeste('B', 11), opcaoTeste('B', 12),
  ];
  const r = diversificarOpcoes(lista);
  assert.equal(r.length, 5);
  assert.deepEqual(r.map((o) => o.totalMin), [5, 6, 7, 10, 11]);
});

// Grafo rico: 3 pontos de troca (T1 no meio do caminho, T2 e T3 desviados).
// T1 tem 4 combinações de linhas, T2 tem 2 e T3 tem 1 — 7 opções no total.
const PONTOS_RICOS = new Map([
  ['O', { id: 'O', lat: -16.70, lng: -49.10, nome: 'Origem' }],
  ['D', { id: 'D', lat: -16.72, lng: -49.10, nome: 'Destino' }],
  ['T1', { id: 'T1', lat: -16.71, lng: -49.10, nome: 'Troca 1' }],
  ['T2', { id: 'T2', lat: -16.71, lng: -49.08, nome: 'Troca 2' }],
  ['T3', { id: 'T3', lat: -16.71, lng: -49.13, nome: 'Troca 3' }],
]);

const GRAFO_RICO = {
  geradoEm: '2026-12-06T00:00:00.000Z',
  totalPontos: 5,
  pontosComLinhas: 5,
  totalLinhas: 9,
  porPonto: {
    O: [{ linha: '101', destino: 'X' }, { linha: '102', destino: 'X' }, { linha: '103', destino: 'X' }, { linha: '104', destino: 'X' }],
    T1: [{ linha: '101', destino: 'X' }, { linha: '102', destino: 'X' }, { linha: '201', destino: 'X' }, { linha: '202', destino: 'X' }],
    T2: [{ linha: '103', destino: 'X' }, { linha: '204', destino: 'X' }, { linha: '205', destino: 'X' }],
    T3: [{ linha: '104', destino: 'X' }, { linha: '206', destino: 'X' }],
    D: [{ linha: '201', destino: 'X' }, { linha: '202', destino: 'X' }, { linha: '204', destino: 'X' }, { linha: '205', destino: 'X' }, { linha: '206', destino: 'X' }],
  },
  porLinha: {
    '101': ['O', 'T1'], '102': ['O', 'T1'],
    '103': ['O', 'T2'],
    '104': ['O', 'T3'],
    '201': ['T1', 'D'], '202': ['T1', 'D'],
    '204': ['T2', 'D'], '205': ['T2', 'D'],
    '206': ['T3', 'D'],
  },
};

test('planejarRota: diversifica os pontos de baldeação em vez de repetir o mesmo', () => {
  const rotas = planejarRota('O', 'D', { grafo: GRAFO_RICO, pontos: PONTOS_RICOS });
  assert.equal(rotas.length, 5);
  const porTroca = {};
  for (const r of rotas) porTroca[r.baldeacao.id] = (porTroca[r.baldeacao.id] ?? 0) + 1;
  assert.deepEqual(porTroca, { T1: 2, T2: 2, T3: 1 });
  const totais = rotas.map((r) => r.totalMin);
  assert.deepEqual(totais, [...totais].sort((a, b) => a - b), 'lista segue ordenada por tempo total');
  const t1 = rotas.filter((r) => r.baldeacao.id === 'T1').map((r) => r.totalMin);
  const t2 = rotas.filter((r) => r.baldeacao.id === 'T2').map((r) => r.totalMin);
  const t3 = rotas.filter((r) => r.baldeacao.id === 'T3').map((r) => r.totalMin);
  assert.ok(Math.max(...t1) < Math.min(...t2), 'T1 é mais rápido que T2');
  assert.ok(Math.max(...t2) < Math.min(...t3), 'T2 é mais rápido que T3');
});
