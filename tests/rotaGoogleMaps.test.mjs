import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { montarUrlRotaGoogleMaps, montarUrlEsquemaGoogleMaps, ehIosStandalone } from '../utils/rotaGoogleMaps.ts';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('URL do Google Maps vai no transporte público, com origem e destino', () => {
  const url = new URL(montarUrlRotaGoogleMaps('-16.7335,-49.0849', 'Terminal Senador Canedo'));
  assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/dir/');
  assert.equal(url.searchParams.get('api'), '1');
  assert.equal(url.searchParams.get('origin'), '-16.7335,-49.0849');
  assert.equal(url.searchParams.get('destination'), 'Terminal Senador Canedo');
  assert.equal(url.searchParams.get('travelmode'), 'transit');
});

test('aba Rota tem origem, destino, inverter e botão do Google Maps', () => {
  const tab = read('components/tabs/RouteTab.tsx');
  assert.match(tab, /Minha localização/);
  assert.match(tab, /Inverter origem e destino/);
  assert.match(tab, /Ver rotas de ônibus no Google Maps/);
  assert.doesNotMatch(tab, /Em manutenção/);
});

test('/sobre e tour falam do planejador via Google Maps', () => {
  assert.match(read('public/landing.html'), /Planejador de rota[\s\S]*?Google Maps/);
  assert.match(read('components/GuidedTour.tsx'), /rota de ônibus no Google Maps/);
});

test('Modo Viagem continua usando o planejador por baixo', () => {
  assert.match(read('components/TripModeOverlay.tsx'), /from '..\/utils\/planejador'/);
});

test('botão abre o Maps no gesto do toque, sem esperar o GPS (iPhone/PWA)', () => {
  const tab = read('components/tabs/RouteTab.tsx');
  // GPS pré-buscado ao abrir a aba e janela aberta de forma síncrona:
  // window.open depois de await é bloqueado pelo Safari no iPhone.
  assert.match(tab, /useEffect\(\(\) => \{[\s\S]*?pegarGps\(\)/);
  assert.match(tab, /window\.open\('about:blank', '_blank'\)/);
  assert.doesNotMatch(tab, /await pegarGps/);
  assert.match(tab, /Localização negada\. Permita a localização ou digite o endereço\./);
});

test('PWA do iPhone abre o app Google Maps, sem prender a volta na folha do Safari', () => {
  const url = new URL(montarUrlEsquemaGoogleMaps('-16.7335,-49.0849', 'Terminal Senador Canedo'));
  assert.equal(url.protocol, 'comgooglemaps:');
  assert.equal(url.searchParams.get('saddr'), '-16.7335,-49.0849');
  assert.equal(url.searchParams.get('daddr'), 'Terminal Senador Canedo');
  assert.equal(url.searchParams.get('directionsmode'), 'transit');
  assert.equal(ehIosStandalone('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', true), true);
  assert.equal(ehIosStandalone('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', false), false);
  assert.equal(ehIosStandalone('Mozilla/5.0 (Linux; Android 14)', true), false);
  const tab = read('components/tabs/RouteTab.tsx');
  assert.match(tab, /montarUrlEsquemaGoogleMaps/);
  assert.match(tab, /visibilitychange/);
});
