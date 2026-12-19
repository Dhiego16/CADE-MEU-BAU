// Aviso de atualização do APK Android.
//
// O APK é uma casca (Capacitor) que abre cademeubau.com.br: tela, função
// e correção do site chegam sozinhas, sem baixar nada. Só a casca (ícone,
// permissão, parte nativa) exige APK novo. Esta checagem mora no site —
// justamente o que o APK carrega — então alcança também quem já tem a
// versão atual instalada, sem precisar de uma casca nova para começar.
//
// Como funciona:
// - public/apk.json anuncia a casca mais recente publicada (versionCode,
//   versionName, link oficial e "novidades": lista curta, em linguagem
//   simples, do que mudou, do que foi adicionado e do que foi removido
//   naquela casca). Ao lançar casca nova, atualizar esse arquivo —
//   versão E novidades — junto com VERSAO_CODIGO/VERSAO_NOME em
//   scripts/android_preparar.py e o marcador em capacitor.config.ts
//   (o teste tests/apkUpdate.test.mjs garante que os três batem e que
//   as novidades estão preenchidas). As novidades aparecem no modal
//   "Nova versão do aplicativo" e na tela de atualização; sem
//   novidades, nada muda na tela.
// - A versão instalada vem, nesta ordem: do plugin nativo
//   AtualizacaoApk.info() (a casca sabe a própria versão), do marcador
//   CadeMeuBauAPK/<versionCode> no user-agent (android.appendUserAgent
//   no capacitor.config.ts) e, sem nenhum dos dois, da primeira casca
//   oficial (1.2.0), anterior ao marcador. O marcador já esteve fora do
//   bloco android da config e nunca chegou ao user-agent: quem confiava
//   só nele via sempre a base antiga e o aviso de atualização repetia
//   mesmo já estando na última versão (18/12/2026).
// - Fora do APK (site, PWA, iPhone) nada aparece: a checagem só roda com
//   a ponte nativa do Capacitor presente.
// - "Depois" adia o aviso por 3 dias para aquela versão; se sair uma
//   casca ainda mais nova, avisa de novo sem esperar o prazo.

import { confirmar } from './popup.ts';

export const APK_DOWNLOAD_URL =
  'https://github.com/Dhiego16/CADE-MEU-BAU/releases/download/android/cade-meu-bau.apk';

/** Primeira casca oficial (1.2.0), anterior ao marcador no user-agent. */
export const APK_VERSAO_BASE_SEM_MARCADOR = 202612181;

export const APK_ADIADO_KEY = 'cade_meu_bau_apk_adiado';
export const APK_ADIAR_MS = 3 * 24 * 60 * 60 * 1000;

export interface ApkPublicado {
  versionCode: number;
  versionName: string;
  url: string;
  /** O que mudou na casca, em linguagem simples. Ausente = sem lista. */
  novidades?: string[];
}

export interface ApkAdiado {
  versionCode: number;
  em: number;
}

/** Só dentro do APK (ponte nativa do Capacitor injetada pela casca). */
export function ehAppNativo(
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined,
): boolean {
  if (!win) return false;
  const cap = (win as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

/**
 * versionCode da casca instalada, ou null fora do APK.
 * Sem marcador no user-agent = primeira casca oficial (base conhecida).
 */
export function versaoInstaladaApk(
  userAgent: string,
  nativo: boolean,
): number | null {
  if (!nativo) return null;
  const marcador = /CadeMeuBauAPK\/(\d+)/.exec(userAgent);
  if (marcador) return Number(marcador[1]);
  return APK_VERSAO_BASE_SEM_MARCADOR;
}

/** Novidades da casca: só texto curto, no máximo 6 itens. */
export function parseNovidadesApk(data: unknown): string[] | undefined {
  if (!Array.isArray(data)) return undefined;
  const itens = data
    .filter((item): item is string => typeof item === 'string')
    .map(item => item.trim().slice(0, 140))
    .filter(Boolean)
    .slice(0, 6);
  return itens.length ? itens : undefined;
}

/** Valida o /apk.json; link só é aceito se for o oficial da release. */
export function parseApkPublicado(data: unknown): ApkPublicado | null {
  if (!data || typeof data !== 'object') return null;
  const { versionCode, versionName, url, novidades } = data as Record<string, unknown>;
  if (typeof versionCode !== 'number' || !Number.isInteger(versionCode) || versionCode <= 0) {
    return null;
  }
  if (typeof versionName !== 'string' || !versionName.trim()) return null;
  if (url !== APK_DOWNLOAD_URL) return null;
  const lista = parseNovidadesApk(novidades);
  return {
    versionCode,
    versionName: versionName.trim(),
    url,
    ...(lista ? { novidades: lista } : {}),
  };
}

export function parseApkAdiado(raw: string | null): ApkAdiado | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (typeof data.versionCode !== 'number' || typeof data.em !== 'number') return null;
    return { versionCode: data.versionCode, em: data.em };
  } catch {
    return null;
  }
}

/** Mostra o aviso só se há casca mais nova e o "depois" não está valendo. */
export function deveAvisarApk(input: {
  instalada: number | null;
  publicado: ApkPublicado | null;
  adiado: ApkAdiado | null;
  agora: number;
}): boolean {
  const { instalada, publicado, adiado, agora } = input;
  if (instalada === null || !publicado) return false;
  if (publicado.versionCode <= instalada) return false;
  if (
    adiado &&
    adiado.versionCode >= publicado.versionCode &&
    agora - adiado.em < APK_ADIAR_MS
  ) {
    return false;
  }
  return true;
}

/** Evento que abre a telinha de download dentro do app (AtualizacaoApkHost). */
export const ATUALIZACAO_APK_EVENT = 'cade-atualizacao-apk';

export interface ProgressoDownloadApk {
  percentual: number;
  baixados: number;
  total: number;
}

export interface ApkGuardado {
  versionCode: number | null;
  versionName?: string;
}

/**
 * O APK já baixado e guardado no aparelho serve para instalar sem
 * baixar de novo só se for exatamente a versão anunciada. Versão
 * diferente ou arquivo ilegível (incompleto/corrompido, versionCode
 * null) baixa de novo.
 */
export function apkGuardadoServe(
  guardado: ApkGuardado | null,
  publicado: ApkPublicado,
): boolean {
  return guardado?.versionCode === publicado.versionCode;
}

export interface PluginAtualizacaoApk {
  baixado?: () => Promise<ApkGuardado>;
  baixar: (opcoes: { url: string }) => Promise<{ baixado: boolean }>;
  instalar: () => Promise<{ instalando?: boolean; precisaPermissao?: boolean }>;
  info: () => Promise<{ versionCode: number; versionName: string }>;
  addListener: (
    evento: 'progresso',
    ouvinte: (progresso: ProgressoDownloadApk) => void,
  ) => Promise<{ remove: () => Promise<void> }>;
}

/**
 * Plugin nativo de download/instalação (casca 1.2.2+). Casca antiga não
 * tem o plugin: retorna null e o aviso cai no download pelo navegador,
 * como era antes — a partir da casca nova, baixa dentro do app.
 */
export function pluginAtualizacaoApk(
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined,
): PluginAtualizacaoApk | null {
  if (!win) return null;
  const cap = (win as unknown as {
    Capacitor?: { Plugins?: Record<string, unknown> };
  }).Capacitor;
  const plugin = cap?.Plugins?.AtualizacaoApk as PluginAtualizacaoApk | undefined;
  return plugin && typeof plugin.baixar === 'function' ? plugin : null;
}

function abrirDownload(url: string): void {
  // Link externo: a casca abre no navegador do aparelho, que baixa o APK
  // e oferece instalar por cima (mesma assinatura, sem desinstalar).
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Começa o download da casca nova: dentro do app com progresso (plugin
 * nativo) ou, em casca antiga sem o plugin, pelo navegador como antes.
 */
export function iniciarDownloadAtualizacao(publicado: ApkPublicado): void {
  if (pluginAtualizacaoApk()) {
    window.dispatchEvent(
      new CustomEvent(ATUALIZACAO_APK_EVENT, { detail: { publicado } }),
    );
  } else {
    abrirDownload(publicado.url);
  }
}

/** Consulta manual (botão em Minha conta): instalada x publicada. */
/** Versão instalada de verdade: plugin nativo primeiro, marcador depois. */
export async function versaoInstaladaReal(): Promise<number | null> {
  if (!ehAppNativo()) return null;
  try {
    const info = await pluginAtualizacaoApk()?.info();
    if (info && Number.isInteger(info.versionCode) && info.versionCode > 0) {
      return info.versionCode;
    }
  } catch { /* cai no marcador/base abaixo */ }
  return versaoInstaladaApk(navigator.userAgent, true);
}

export async function consultarAtualizacaoApk(): Promise<{
  instalada: number | null;
  publicado: ApkPublicado | null;
}> {
  const instalada = await versaoInstaladaReal();
  const res = await fetch('/apk.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('apk.json indisponível');
  return { instalada, publicado: parseApkPublicado(await res.json()) };
}

/** Nome conhecido da casca instalada, para mostrar em Minha conta. */
export function nomeVersaoInstalada(
  instalada: number | null,
  publicado: ApkPublicado | null,
): string | null {
  if (instalada === null) return null;
  if (publicado && publicado.versionCode === instalada) return publicado.versionName;
  // Os códigos são sequenciais a partir da casca base (1.2.0): derivar o
  // nome evita o número sumir quando uma casca nova ainda não entrou numa
  // lista manual (foi o que aconteceu com a 1.2.9 na tela de abertura).
  if (instalada >= APK_VERSAO_BASE_SEM_MARCADOR) {
    return `1.2.${instalada - APK_VERSAO_BASE_SEM_MARCADOR}`;
  }
  return null;
}

/**
 * Checagem completa, chamada uma vez por abertura do app. Silenciosa em
 * qualquer falha (sem rede, json inválido, fora do APK): atualização de
 * casca nunca pode atrapalhar o uso.
 */
export async function verificarAtualizacaoApk(): Promise<void> {
  try {
    const instalada = await versaoInstaladaReal();
    if (instalada === null) return;

    const res = await fetch('/apk.json', { cache: 'no-store' });
    if (!res.ok) return;
    const publicado = parseApkPublicado(await res.json());
    const adiado = parseApkAdiado(localStorage.getItem(APK_ADIADO_KEY));
    if (!deveAvisarApk({ instalada, publicado, adiado, agora: Date.now() })) return;
    if (!publicado) return;

    const baixar = await confirmar({
      titulo: 'Nova versão do aplicativo',
      mensagem: publicado.novidades?.length
        ? `Versão ${publicado.versionName} disponível.\n\nO que mudou:\n${publicado.novidades.map(item => `• ${item}`).join('\n')}`
        : `Versão ${publicado.versionName} disponível.`,
      textoConfirmar: 'Baixar agora',
      textoCancelar: 'Depois',
    });

    if (baixar) {
      iniciarDownloadAtualizacao(publicado);
    } else {
      localStorage.setItem(
        APK_ADIADO_KEY,
        JSON.stringify({ versionCode: publicado.versionCode, em: Date.now() }),
      );
    }
  } catch { /* silencioso: nunca atrapalha o uso */ }
}
