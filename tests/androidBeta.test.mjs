import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// APK Android beta: a /sobre oferece o download de teste com os avisos
// honestos (versão de teste, fonte desconhecida e push ainda sem funcionar).
const root = fileURLToPath(new URL('../', import.meta.url));
const landing = readFileSync(join(root, 'public/landing.html'), 'utf8');

test('/sobre tem a seção discreta de teste no Android (beta)', () => {
  assert.match(landing, /id="android-beta"/);
  assert.match(landing, /Testar no Android \(beta\)/);
  assert.match(landing, /Versão de teste/);
});

test('botão baixa o APK da release estável android-beta', () => {
  assert.match(
    landing,
    /href="https:\/\/github\.com\/Dhiego16\/CADE-MEU-BAU\/releases\/download\/android-beta\/cade-meu-bau-beta\.apk"/
  );
  assert.match(landing, /Baixar APK beta/);
});

test('avisos: fonte desconhecida e alertas push ainda não funcionam', () => {
  assert.match(landing, /permitir a instalação de fonte desconhecida/);
  assert.match(landing, /alertas push \(aviso de ônibus chegando\) ainda não funcionam/);
});
