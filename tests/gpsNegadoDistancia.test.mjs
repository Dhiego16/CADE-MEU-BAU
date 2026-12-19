import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatarMetros, rotuloDistanciaOnibus } from '../utils/distanciaOnibus.ts';

const ler = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// Anomalia de 18/12/2026: no Modo Viagem o selo "GPS NEGADO" aparecia junto
// de "a 180 m do ponto". A distância é do ÔNIBUS (GPS do veículo no feed ao
// vivo) até o ponto — não depende do GPS do celular —, mas o rótulo não
// dizia de quem era e era lido como distância do usuário.
test('distância do ônibus: rótulo diz de quem é a distância', () => {
  assert.equal(rotuloDistanciaOnibus(180), 'Ônibus a 180 m do ponto');
  assert.equal(rotuloDistanciaOnibus(50), 'Ônibus no ponto');
  assert.equal(rotuloDistanciaOnibus(2400), 'Ônibus a 2.4 km do ponto');
  assert.equal(formatarMetros(184), '180 m');
});

test('Modo Viagem: selo usa o rótulo do ônibus e o GPS negado é o do usuário', () => {
  const overlay = ler('components/TripModeOverlay.tsx');
  assert.ok(overlay.includes('rotuloDistanciaOnibus(busInfo.distM)'));
  assert.ok(!overlay.includes('`a ${formatarMetros(busInfo.distM)} do ponto`'),
    'rótulo ambíguo sem dizer que é o ônibus não pode voltar');
  assert.ok(overlay.includes('Seu GPS negado'));
  // Distância do ônibus continua vindo do feed ao vivo x coordenadas do ponto
  assert.ok(overlay.includes('distMeters(stopPos, [bus.lat, bus.lng])'));
});

test('GPS negado depois de concedido: posição, rota e distância velhas somem', () => {
  const hook = ler('hooks/useTripMode.ts');
  assert.ok(hook.includes('err.code !== err.PERMISSION_DENIED'),
    'timeout/indisponível não pode virar "GPS negado"');
  assert.ok(hook.includes('setUserLocation(null)'));
  assert.ok(hook.includes('setRouteInfo(null)'));

  const overlay = ler('components/TripModeOverlay.tsx');
  assert.ok(overlay.includes('userMarkerRef.current.remove()'),
    'marcador do usuário some sem posição válida');
  assert.ok(overlay.includes('routeLayerRef.current.forEach((l) => l.remove())'),
    'linha da rota some sem rota válida');
  assert.ok(overlay.includes('setDistDescidaM(null)'),
    'distância de descida velha some sem GPS');
  assert.ok(overlay.includes('Seu GPS está negado — libere a localização'));
});

test('outras telas: negado limpa o dado derivado da posição velha', () => {
  assert.ok(ler('hooks/useRoutePlanner.ts').includes("setLocStatus('negado'); setUserLoc(null)"));
  assert.ok(ler('hooks/useNearbyStops.ts').includes('setNearbyStops([])'));
  assert.ok(ler('hooks/useRoutineTracking.ts').includes('setWalkingMinutes(null)'));
  // Busca: pontos próximos (com distância) só com GPS concedido
  const busca = ler('components/tabs/SearchTab.tsx');
  assert.ok(busca.includes("locationStatus === 'granted' && nearbyStops.length > 0"));
});

test('MiniMap: faixa de ponto não cadastrado não promete centro na sua localização sem GPS', () => {
  const mini = ler('components/MiniMap.tsx');
  assert.ok(mini.includes('userCoords'));
  assert.ok(mini.includes('não conseguimos sua localização'));
});
