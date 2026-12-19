import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APK_ADIAR_MS,
  APK_DOWNLOAD_URL,
  APK_VERSAO_BASE_SEM_MARCADOR,
  deveAvisarApk,
  parseApkAdiado,
  parseApkPublicado,
  parseNovidadesApk,
  versaoInstaladaApk,
} from '../utils/apkUpdate.ts';

// Aviso de atualização do APK: a checagem mora no site (que a casca
// carrega), só roda dentro do APK e compara a casca instalada com a
// anunciada em public/apk.json.
const root = fileURLToPath(new URL('../', import.meta.url));
const apkJson = JSON.parse(readFileSync(join(root, 'public/apk.json'), 'utf8'));
const capacitorConfig = readFileSync(join(root, 'capacitor.config.ts'), 'utf8');
const preparar = readFileSync(join(root, 'scripts/android_preparar.py'), 'utf8');
const app = readFileSync(join(root, 'App.tsx'), 'utf8');
const landing = readFileSync(join(root, 'public/landing.html'), 'utf8');

test('apk.json anuncia a casca atual com o link oficial', () => {
  const publicado = parseApkPublicado(apkJson);
  assert.ok(publicado);
  assert.equal(publicado.url, APK_DOWNLOAD_URL);
  assert.ok(publicado.versionCode >= APK_VERSAO_BASE_SEM_MARCADOR);
});

test('versão bate nos três lugares: apk.json, capacitor.config e android_preparar', () => {
  const marcador = /CadeMeuBauAPK\/(\d+)/.exec(capacitorConfig);
  const codigo = /VERSAO_CODIGO = (\d+)/.exec(preparar);
  const nome = /VERSAO_NOME = "([^"]+)"/.exec(preparar);
  assert.ok(marcador && codigo && nome);
  assert.equal(Number(marcador[1]), apkJson.versionCode);
  assert.equal(Number(codigo[1]), apkJson.versionCode);
  assert.equal(nome[1], apkJson.versionName);
});

test('fora do APK não há versão instalada (site/PWA/iPhone nunca veem)', () => {
  assert.equal(versaoInstaladaApk('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', false), null);
  assert.equal(versaoInstaladaApk('Mozilla/5.0 CadeMeuBauAPK/202612181', false), null);
});

test('casca sem marcador é a primeira oficial; com marcador lê o código', () => {
  assert.equal(
    versaoInstaladaApk('Mozilla/5.0 (Linux; Android 13; wv)', true),
    APK_VERSAO_BASE_SEM_MARCADOR,
  );
  assert.equal(
    versaoInstaladaApk('Mozilla/5.0 (Linux; Android 13; wv) CadeMeuBauAPK/202701011', true),
    202701011,
  );
});

test('avisa só quando a publicada é mais nova que a instalada', () => {
  const publicado = { versionCode: 202701011, versionName: '1.3.0', url: APK_DOWNLOAD_URL };
  const base = { publicado, adiado: null, agora: 1_000_000 };
  assert.equal(deveAvisarApk({ ...base, instalada: 202612181 }), true);
  assert.equal(deveAvisarApk({ ...base, instalada: 202701011 }), false);
  assert.equal(deveAvisarApk({ ...base, instalada: 202701021 }), false);
  assert.equal(deveAvisarApk({ ...base, instalada: null }), false);
  assert.equal(deveAvisarApk({ ...base, instalada: 202612181, publicado: null }), false);
});

test('"depois" adia 3 dias para aquela versão; versão ainda mais nova avisa já', () => {
  const agora = 10 * APK_ADIAR_MS;
  const adiado = { versionCode: 202701011, em: agora - 1000 };
  const publicado = { versionCode: 202701011, versionName: '1.3.0', url: APK_DOWNLOAD_URL };
  assert.equal(deveAvisarApk({ instalada: 202612181, publicado, adiado, agora }), false);
  assert.equal(
    deveAvisarApk({ instalada: 202612181, publicado, adiado, agora: agora + APK_ADIAR_MS }),
    true,
  );
  const maisNova = { ...publicado, versionCode: 202701021, versionName: '1.3.1' };
  assert.equal(deveAvisarApk({ instalada: 202612181, publicado: maisNova, adiado, agora }), true);
});

test('apk.json inválido ou com link estranho é recusado', () => {
  assert.equal(parseApkPublicado(null), null);
  assert.equal(parseApkPublicado({ versionCode: '1', versionName: '1.3.0', url: APK_DOWNLOAD_URL }), null);
  assert.equal(
    parseApkPublicado({ versionCode: 2, versionName: '1.3.0', url: 'https://exemplo.com/app.apk' }),
    null,
  );
  assert.equal(parseApkAdiado('lixo'), null);
  assert.deepEqual(parseApkAdiado('{"versionCode":2,"em":3}'), { versionCode: 2, em: 3 });
});

test('App chama a checagem e a /sobre explica a atualização', () => {
  assert.match(app, /verificarAtualizacaoApk/);
  assert.match(landing, /versão nova, o app avisa e atualiza por dentro/);
});

test('download dentro do app: telinha com progresso, erro e instalar', () => {
  const host = readFileSync(join(root, 'components/AtualizacaoApkHost.tsx'), 'utf8');
  assert.match(host, /role="progressbar"/);
  assert.match(host, /Baixando\.\.\./);
  assert.match(host, /Tentar de novo/);
  assert.match(host, /Instalar agora/);
  assert.match(host, /precisaPermissao/);
  assert.match(app, /AtualizacaoApkHost/);
});

test('plugin nativo baixa e instala sem navegador; casca antiga cai no navegador', () => {
  assert.match(preparar, /class AtualizacaoApkPlugin/);
  assert.match(preparar, /REQUEST_INSTALL_PACKAGES/);
  assert.match(preparar, /FileProvider/);
  assert.match(preparar, /registerPlugin\(AtualizacaoApkPlugin\.class\)/);
  const utils = readFileSync(join(root, 'utils/apkUpdate.ts'), 'utf8');
  assert.match(utils, /pluginAtualizacaoApk\(\)/);
  assert.match(utils, /abrirDownload\(publicado\.url\)/);
});

test('marcador fica dentro do bloco android da config (fora dele é ignorado)', () => {
  assert.match(capacitorConfig, /android:\s*\{[\s\S]*?appendUserAgent: 'CadeMeuBauAPK\/\d+'/);
});

test('versão instalada vem do plugin nativo antes do marcador (sem loop de aviso)', () => {
  const utils = readFileSync(join(root, 'utils/apkUpdate.ts'), 'utf8');
  assert.match(utils, /versaoInstaladaReal/);
  assert.match(utils, /pluginAtualizacaoApk\(\)\?\.info\(\)/);
  // Checagem automática e botão manual usam a versão real, não só o UA.
  assert.equal((utils.match(/await versaoInstaladaReal\(\)/g) || []).length, 2);
  // Na última versão, não avisa nem baixa de novo.
  const publicado = parseApkPublicado(apkJson);
  assert.equal(deveAvisarApk({ instalada: publicado.versionCode, publicado, adiado: null, agora: 0 }), false);
});

test('modais da atualização e do tutorial centralizados na tela', () => {
  for (const arquivo of ['components/AtualizacaoApkHost.tsx', 'components/PopupHost.tsx', 'components/modals/IosInstallModal.tsx']) {
    const fonte = readFileSync(join(root, arquivo), 'utf8');
    assert.match(fonte, /flex items-center justify-center/, arquivo);
    assert.doesNotMatch(fonte, /items-end/, arquivo);
    assert.match(fonte, /text-center/, arquivo);
  }
});

test('Minha conta tem Verificar atualização e a versão instalada, só no APK', () => {
  const conta = readFileSync(join(root, 'components/AccountPanel.tsx'), 'utf8');
  assert.match(conta, /Verificar atualização/);
  assert.match(conta, /Versão instalada:/);
  assert.match(conta, /\{noApk && \(/);
  assert.match(conta, /iniciarDownloadAtualizacao\(publicado\)/);
});

test('novidades da casca: apk.json traz a lista e o modal/tela exibem', () => {
  // Regra (19/12/2026): toda casca nova preenche "novidades" no
  // apk.json junto do bump de versão — o que mudou/adicionou/removeu,
  // em linguagem simples.
  const publicado = parseApkPublicado(apkJson);
  assert.ok(Array.isArray(publicado.novidades) && publicado.novidades.length > 0);
  for (const item of publicado.novidades) {
    assert.equal(typeof item, 'string');
    assert.ok(item.trim().length > 0);
  }
  const utils = readFileSync(join(root, 'utils/apkUpdate.ts'), 'utf8');
  assert.match(utils, /O que mudou:/);
  const host = readFileSync(join(root, 'components/AtualizacaoApkHost.tsx'), 'utf8');
  assert.match(host, /publicado\.novidades/);
  assert.match(host, /O que mudou:/);
  const popup = readFileSync(join(root, 'components/PopupHost.tsx'), 'utf8');
  assert.match(popup, /whitespace-pre-line/);
});

test('novidades inválidas somem sem quebrar o aviso; sem lista, nada muda', () => {
  assert.equal(parseNovidadesApk(undefined), undefined);
  assert.equal(parseNovidadesApk('texto'), undefined);
  assert.equal(parseNovidadesApk([]), undefined);
  assert.equal(parseNovidadesApk(['', '   ', 42, null]), undefined);
  assert.deepEqual(parseNovidadesApk(['  Login novo  ', '', 7]), ['Login novo']);
  assert.equal(parseNovidadesApk(Array.from({ length: 9 }, (_, i) => `item ${i}`)).length, 6);
  const semLista = parseApkPublicado({ versionCode: 2, versionName: '1.3.0', url: APK_DOWNLOAD_URL });
  assert.equal('novidades' in semLista, false);
  const comLista = parseApkPublicado({
    versionCode: 2, versionName: '1.3.0', url: APK_DOWNLOAD_URL, novidades: ['Mudou X'],
  });
  assert.deepEqual(comLista.novidades, ['Mudou X']);
});
