import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// APK Android oficial: a /sobre oferece o download oficial com push FCM
// (alertas com o app fechado) e as instruções de instalação fora da loja.
const root = fileURLToPath(new URL('../', import.meta.url));
const landing = readFileSync(join(root, 'public/landing.html'), 'utf8');

test('/sobre tem a seção oficial do app para Android', () => {
  assert.match(landing, /id="android"/);
  assert.match(landing, /Baixar o app no Android/);
  assert.match(landing, /Versão oficial/);
  assert.doesNotMatch(landing, /android-beta|APK beta|versão de teste/i);
});

test('botão baixa o APK da release oficial android', () => {
  assert.match(
    landing,
    /href="https:\/\/github\.com\/Dhiego16\/CADE-MEU-BAU\/releases\/download\/android\/cade-meu-bau\.apk"/
  );
  assert.match(landing, /Baixar o app para Android/);
});

test('instruções: fonte desconhecida, notificações e alertas com app fechado', () => {
  assert.match(landing, /permitir a instalação de fonte desconhecida/);
  assert.match(landing, /aceite as notificações/);
  assert.match(landing, /alertas de ônibus chegando mesmo com o app fechado/);
  assert.doesNotMatch(landing, /alertas push .* ainda não funcionam/);
});
