import test from 'node:test';
import assert from 'node:assert/strict';
import {
  montarMensagemFcm, lerContaServicoFcm, inscricaoValida,
} from '../worker/cade-meu-bau-alerts.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

test('mensagem FCM leva título, corpo, url e canal de alertas', () => {
  const m = montarMensagemFcm('token123', 'Baú chegando!', 'O baú 328 chega em 5 min', {
    url: '/?ponto=31700&linha=328',
  });
  assert.equal(m.message.token, 'token123');
  assert.equal(m.message.notification.title, 'Baú chegando!');
  assert.equal(m.message.data.url, '/?ponto=31700&linha=328');
  assert.equal(m.message.android.priority, 'high');
  assert.equal(m.message.android.notification.channel_id, 'alertas');
  // Ícone pequeno do ônibus + cor do app: sem isto o Android mostra
  // um círculo genérico na notificação (visto no moto g22).
  assert.equal(m.message.android.notification.icon, 'ic_stat_onibus');
  assert.equal(m.message.android.notification.color, '#FACC15');
  assert.match(m.message.android.notification.image, /icon-512x512\.png$/);
});

test('conta de serviço: JSON puro, entre aspas e inválido', () => {
  const conta = { client_email: 'a@b.iam.gserviceaccount.com', private_key: 'k', project_id: 'cademeubau-login' };
  assert.deepEqual(lerContaServicoFcm(JSON.stringify(conta)), conta);
  assert.deepEqual(lerContaServicoFcm(JSON.stringify(JSON.stringify(conta))), conta);
  assert.equal(lerContaServicoFcm('não é json'), null);
  assert.equal(lerContaServicoFcm('{"client_email":"a"}'), null);
  assert.equal(lerContaServicoFcm(undefined), null);
});

test('inscrição válida: Web Push https ou token FCM', () => {
  assert.equal(inscricaoValida({ endpoint: 'https://push.example/abc' }), true);
  assert.equal(inscricaoValida({ endpoint: 'http://push.example/abc' }), false);
  assert.equal(inscricaoValida({ fcmToken: 'x'.repeat(140), platform: 'android' }), true);
  assert.equal(inscricaoValida({ fcmToken: 'curto' }), false);
  assert.equal(inscricaoValida(null), false);
  assert.equal(inscricaoValida({}), false);
});

test('app registra token FCM só no nativo e mantém Web Push no PWA', () => {
  const hook = readFileSync(join(root, 'hooks/usePushNotifications.ts'), 'utf8');
  assert.match(hook, /@capacitor\/push-notifications/);
  // A detecção do nativo mora no util compartilhado (isNativePlatform).
  assert.match(hook, /ehAppNativo/);
  assert.match(readFileSync(join(root, 'utils/apkUpdate.ts'), 'utf8'), /isNativePlatform/);
  assert.match(hook, /fcmToken: token/);
  assert.match(hook, /subscribeToPush/);
  assert.match(hook, /pushNotificationActionPerformed/);
});
