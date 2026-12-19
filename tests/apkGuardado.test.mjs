import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APK_DOWNLOAD_URL, apkGuardadoServe } from '../utils/apkUpdate.ts';

// Quem baixou a atualização e não instalou não baixa tudo de novo:
// o arquivo guardado no aparelho é reaproveitado se for exatamente a
// versão anunciada; versão diferente ou arquivo ilegível baixa de novo.
const root = fileURLToPath(new URL('../', import.meta.url));
const host = readFileSync(join(root, 'components/AtualizacaoApkHost.tsx'), 'utf8');
const preparar = readFileSync(join(root, 'scripts/android_preparar.py'), 'utf8');
const publicado = { versionCode: 202612188, versionName: '1.2.7', url: APK_DOWNLOAD_URL };

test('arquivo guardado da mesma versão serve sem baixar de novo', () => {
  assert.equal(apkGuardadoServe({ versionCode: 202612188 }, publicado), true);
});

test('versão diferente, ilegível ou ausente baixa de novo', () => {
  assert.equal(apkGuardadoServe({ versionCode: 202612187 }, publicado), false);
  assert.equal(apkGuardadoServe({ versionCode: null }, publicado), false);
  assert.equal(apkGuardadoServe(null, publicado), false);
});

test('telinha confere o guardado antes de baixar e oferece instalar', () => {
  assert.match(host, /plugin\?\.baixado\?\.\(\)/);
  assert.match(host, /apkGuardadoServe\(guardado, alvo\)/);
  assert.match(host, /já está baixada neste aparelho/);
  assert.match(host, /items-center justify-center/);
});

test('plugin lê a versão do arquivo guardado e confere o pacote', () => {
  assert.match(preparar, /public void baixado\(PluginCall call\)/);
  assert.match(preparar, /getPackageArchiveInfo/);
  assert.match(preparar, /getPackageName\(\)\.equals\(info\.packageName\)/);
});
