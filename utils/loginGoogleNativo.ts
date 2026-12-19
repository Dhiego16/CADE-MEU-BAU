// Login Google nativo dentro do APK Android.
//
// No site/PWA/iPhone o login continua pelo fluxo web do Firebase
// (popup/redirecionamento). Dentro do APK, a casca tem o plugin
// LoginGoogle (Credential Manager do Android): abre o seletor de conta
// do próprio aparelho, sem sair para o navegador, e devolve o idToken
// para o site entregar ao Firebase Auth (signInWithCredential).
// Casca antiga sem o plugin retorna null e o login cai no fluxo web,
// como era antes.

import { ehAppNativo } from './apkUpdate.ts';

export interface PluginLoginGoogle {
  entrar: () => Promise<{ idToken: string }>;
  sair: () => Promise<void>;
}

export function pluginLoginGoogle(
  win: Window = window,
): PluginLoginGoogle | null {
  if (!ehAppNativo(win)) return null;
  const cap = (win as unknown as {
    Capacitor?: { Plugins?: Record<string, unknown> };
  }).Capacitor;
  const plugin = cap?.Plugins?.LoginGoogle as PluginLoginGoogle | undefined;
  return plugin && typeof plugin.entrar === 'function' ? plugin : null;
}

/** A pessoa fechou o seletor de conta: não é erro, não insistir. */
export function loginGoogleCancelado(err: unknown): boolean {
  const texto = String(
    (err as { message?: string })?.message ?? err ?? '',
  ).toLowerCase();
  return texto.includes('cancel');
}
