import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  mensagemConfirmacaoAlerta,
  mensagemConfirmacaoRecorrente,
} from '../worker/cade-meu-bau-alerts.js';

// 18/12/2026: marcar alerta não confirmava em todo canal — só o de uma
// vez fora do APK mostrava "Alerta configurado!" (com emoji); dentro do
// APK nada chegava e o recorrente não confirmava. Agora o Worker manda
// a confirmação ao registrar, pelo canal do aparelho (FCM/Web Push), e
// dentro do APK o modal próprio confirma na tela com o app aberto.
const root = fileURLToPath(new URL('../', import.meta.url));
const ler = (p) => readFileSync(join(root, p), 'utf8');

test('confirmação do alerta de uma vez diz linha, ponto e minutos, sem emoji', () => {
  const m = mensagemConfirmacaoAlerta({ lineNumber: '328', stopId: '31700', thresholdMinutes: 5 });
  assert.equal(m.title, 'Alerta configurado!');
  assert.match(m.body, /328/);
  assert.match(m.body, /31700/);
  assert.match(m.body, /5 min/);
  assert.doesNotMatch(`${m.title} ${m.body}`, /\p{Extended_Pictographic}/u);
});

test('confirmação do recorrente diz os dias; todos os dias vira "todos os dias"', () => {
  const semana = mensagemConfirmacaoRecorrente({
    lineNumber: '327', stopId: '31700', thresholdMinutes: 10, days: [1, 2, 3, 4, 5],
  });
  assert.equal(semana.title, 'Alerta todo dia criado!');
  assert.match(semana.body, /segunda/);
  assert.match(semana.body, /sexta/);
  assert.match(semana.body, /10 min/);

  const todos = mensagemConfirmacaoRecorrente({
    lineNumber: '327', stopId: '31700', thresholdMinutes: 10, days: [0, 1, 2, 3, 4, 5, 6],
  });
  assert.match(todos.body, /todos os dias/);
});

test('confirmação do "hora de sair" usa o tempo a pé', () => {
  const m = mensagemConfirmacaoRecorrente({
    lineNumber: '327', stopId: '31700', thresholdMinutes: 5, days: [1], walkMinutes: 12,
  });
  assert.equal(m.title, 'Alerta "hora de sair" criado!');
  assert.match(m.body, /~12 min/);
  assert.match(m.body, /sair de casa/);
});

test('Worker manda a confirmação ao registrar alerta de uma vez e recorrente', () => {
  const worker = ler('worker/cade-meu-bau-alerts.js');
  assert.match(worker, /mensagemConfirmacaoAlerta\(\{ stopId, lineNumber, thresholdMinutes \}\)/);
  assert.match(worker, /mensagemConfirmacaoRecorrente\(\{ stopId, lineNumber, thresholdMinutes, days, walkMinutes \}\)/);
  assert.match(worker, /confirmacaoEnviada/);
});

test('cliente não duplica confirmação e não usa emoji em notificação', () => {
  const notif = ler('hooks/useNotifications.ts');
  assert.doesNotMatch(notif, /🚍/);
  // Modal de confirmação só dentro do APK; fora dele quem confirma é o
  // push do Worker (local só como reserva se o registro falhar).
  assert.match(notif, /ehAppNativo\(\)\) \{\s*\/\/ Com o app aberto/);
  assert.match(notif, /else if \(!result\.ok\)/);

  const app = ler('App.tsx');
  assert.match(app, /result\.ok && ehAppNativo\(\)/);
  assert.doesNotMatch(app, /sendNotification\(\s*walkMinutes/);
});
