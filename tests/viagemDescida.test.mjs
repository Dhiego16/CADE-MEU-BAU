import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  URL_SOBRE,
  linkWhatsAppViagem,
  mensagemViagem,
  textoViagem,
} from '../utils/compartilharViagem.ts';
import {
  DISTANCIA_AVISO_M,
  DISTANCIA_CHEGADA_M,
  avaliarDescida,
  distanciaM,
} from '../utils/avisoDescida.ts';

test('compartilhar viagem: texto com linha, destino, descida e tempo, link /sobre', () => {
  const dados = { linha: '081', destino: 'CALDAZINHA', minutos: 12, pontoDescida: 'Terminal Garavelo' };
  assert.equal(
    textoViagem(dados),
    'Estou no ônibus da linha 081 (CALDAZINHA), desço em Terminal Garavelo, chego em ~12 min. Acompanhe pelo Cadê Meu Baú:',
  );
  assert.equal(mensagemViagem(dados), `${textoViagem(dados)} https://cademeubau.com.br/sobre`);
  assert.equal(URL_SOBRE, 'https://cademeubau.com.br/sobre');
  assert.ok(linkWhatsAppViagem(dados).startsWith('https://wa.me/?text='));
  assert.ok(decodeURIComponent(linkWhatsAppViagem(dados)).includes('linha 081'));
});

test('compartilhar viagem: sem estimativa não inventa tempo nem localização', () => {
  const texto = textoViagem({ linha: '328', minutos: null });
  assert.equal(texto, 'Estou no ônibus da linha 328. Acompanhe pelo Cadê Meu Baú:');
  assert.ok(!/-?\d{1,3}\.\d{4,}/.test(texto), 'texto não pode levar coordenada');
  assert.equal(
    textoViagem({ linha: '328', minutos: 0 }),
    'Estou no ônibus da linha 328, chego já já. Acompanhe pelo Cadê Meu Baú:',
  );
});

const PONTO = { lat: -16.7, lng: -49.1 };
// ~111 m por 0,001 de latitude
const pos = (deltaLat, accuracy = 20) => ({ lat: PONTO.lat + deltaLat, lng: PONTO.lng, accuracy });

test('aviso de descida: longe, perto e chegou pelos raios definidos', () => {
  assert.equal(avaliarDescida(pos(0.01), PONTO).estado, 'longe'); // ~1,1 km
  assert.equal(avaliarDescida(pos(0.003), PONTO).estado, 'perto'); // ~333 m
  assert.equal(avaliarDescida(pos(0.0005), PONTO).estado, 'chegou'); // ~55 m
  assert.ok(DISTANCIA_AVISO_M >= 300 && DISTANCIA_AVISO_M <= 500);
  assert.ok(DISTANCIA_CHEGADA_M < DISTANCIA_AVISO_M);
  assert.ok(Math.abs(distanciaM(PONTO, pos(0.001)) - 111) < 3);
});

test('aviso de descida: GPS fraco nunca dispara aviso (sem falso positivo)', () => {
  const av = avaliarDescida(pos(0.0005, 800), PONTO);
  assert.equal(av.estado, 'longe');
  assert.equal(av.gpsFraco, true);
});

test('Modo Viagem: botões novos, ícone de compartilhar do app e texto honesto', () => {
  const overlay = readFileSync(new URL('../components/TripModeOverlay.tsx', import.meta.url), 'utf8');
  assert.ok(overlay.includes('Compartilhar viagem'));
  assert.ok(overlay.includes('Avisar minha descida'));
  assert.ok(overlay.includes('<ShareIcon size={14} color="#facc15" />'));
  assert.ok(overlay.includes('app aberto e a tela ligada'));
  assert.ok(overlay.includes('navigator.share'));
  assert.ok(overlay.includes('wakeLock'));
  assert.ok(!overlay.includes('window.confirm') && !overlay.includes('window.alert'));
});

test('/sobre conta as novidades sem prometer GPS em segundo plano', () => {
  const landing = readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');
  assert.ok(landing.includes('Escolha o ponto de descida'));
  assert.ok(landing.includes('compartilhe a sua viagem'));
  assert.ok(landing.includes('sem mandar a sua localização'));
});
