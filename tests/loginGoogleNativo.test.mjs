import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loginGoogleCancelado, pluginLoginGoogle } from '../utils/loginGoogleNativo.ts';

// Login Google dentro do APK: seletor de conta do Android (plugin
// nativo LoginGoogle), sem abrir o navegador. Fora do APK ou em casca
// antiga sem o plugin, o login segue pelo fluxo web do Firebase.
const root = fileURLToPath(new URL('../', import.meta.url));
const cloud = readFileSync(join(root, 'utils/cloud.ts'), 'utf8');
const preparar = readFileSync(join(root, 'scripts/android_preparar.py'), 'utf8');

const janela = (plugins, nativo = true) => ({
  Capacitor: {
    isNativePlatform: () => nativo,
    Plugins: plugins,
  },
});

test('plugin só aparece dentro do APK com o LoginGoogle na casca', () => {
  const entrar = async () => ({ idToken: 'x' });
  assert.equal(pluginLoginGoogle(janela({ LoginGoogle: { entrar } }))?.entrar, entrar);
  assert.equal(pluginLoginGoogle(janela({ LoginGoogle: { entrar } }, false)), null);
  assert.equal(pluginLoginGoogle(janela({})), null);
  assert.equal(pluginLoginGoogle({}), null);
});

test('cancelar o seletor de conta não é erro', () => {
  assert.equal(loginGoogleCancelado(new Error('cancelado')), true);
  assert.equal(loginGoogleCancelado(new Error('Login Google falhou')), false);
});

test('site entrega o idToken nativo ao Firebase e mantém o fluxo web', () => {
  assert.match(cloud, /pluginLoginGoogle\(\)/);
  assert.match(cloud, /signInWithCredential\(auth, a\.GoogleAuthProvider\.credential\(idToken\)\)/);
  assert.match(cloud, /signInWithPopup\(auth, provider\)/);
  assert.match(cloud, /signInWithRedirect\(auth, provider\)/);
});

test('casca gera e registra o plugin com Credential Manager', () => {
  assert.match(preparar, /@CapacitorPlugin\(name = "LoginGoogle"\)/);
  assert.match(preparar, /GetGoogleIdOption/);
  assert.match(preparar, /registerPlugin\(LoginGooglePlugin\.class\)/);
  assert.match(preparar, /androidx\.credentials:credentials:/);
  assert.match(preparar, /googleid:googleid:/);
});
