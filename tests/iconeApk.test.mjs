import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Ícone do APK na gaveta: o launcher só mostra o centro do foreground
// adaptativo (72dp de 108dp) e mascara em círculo/squircle. Sem
// respiro, a logo sai com zoom e cortada nas bordas.
const root = fileURLToPath(new URL('../', import.meta.url));
const preparar = readFileSync(join(root, 'scripts/android_preparar.py'), 'utf8');

test('foreground adaptativo tem respiro na zona segura', () => {
  const escala = /ESCALA_FOREGROUND = ([\d.]+)/.exec(preparar);
  assert.ok(escala, 'ESCALA_FOREGROUND definida');
  assert.ok(Number(escala[1]) <= 0.75, 'arte encolhida para caber na máscara');
  assert.match(preparar, /com_respiro\(fonte, foreground, ESCALA_FOREGROUND\)/);
});

test('fonte do ícone do APK é a arte cheia, não a maskable já encolhida', () => {
  assert.match(preparar, /FONTE = ROOT \/ "public" \/ "icons" \/ "icon-512x512\.png"/);
});

test('ícone da notificação segue a logo: ônibus com relógio sobreposto', () => {
  // Silhueta monocromática (regra do Android) desenhada a partir da
  // logo oficial, não um ônibus genérico.
  assert.match(preparar, /relógio sobreposto/);
  assert.match(preparar, /Ponteiros recortados às 9h e às 12h, como na logo/);
  assert.match(preparar, /"ic_stat_onibus\.png"/);
  assert.match(preparar, /default_notification_icon/);
  assert.match(preparar, /@drawable\/ic_stat_onibus/);
});
