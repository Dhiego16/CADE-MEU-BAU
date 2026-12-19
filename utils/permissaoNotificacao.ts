// Permissão de notificação: dentro do APK Android quem manda é a
// permissão nativa (Android 13+), não a do navegador — a WebView nem
// tem Notification de verdade e responde "negada" sempre. Por isso
// nenhum texto dentro do APK pode falar em "configurações do
// navegador": o caminho é Configurações do celular > Apps >
// Cadê Meu Baú > Notificações. Fora do APK (site/PWA) a orientação
// continua sendo a do navegador.

import { ehAppNativo } from './apkUpdate.ts';

export { ehAppNativo };

/** Pacote do APK oficial (mesmo do google-services.json / workflow). */
export const APK_PACOTE = 'br.com.dhiegodev.cademeubau';

/**
 * Link que tenta abrir a tela do app nas Configurações do Android.
 * Se a casca não souber abrir, o texto do modal já explica o caminho
 * manual — o botão é um atalho, nunca a única saída.
 */
export function urlConfiguracoesApp(): string {
  return `intent://#Intent;action=android.settings.APPLICATION_DETAILS_SETTINGS;data=package:${APK_PACOTE};end`;
}

/** Mensagem quando a permissão foi negada (modal de aviso). */
export function textoPermissaoNegada(nativo: boolean): string {
  return nativo
    ? 'Permissão de notificação negada. Para ativar, abra as Configurações do celular, toque em Apps, depois em Cadê Meu Baú e em Notificações, e permita as notificações.'
    : 'Permissão de notificação negada. Ative nas configurações do navegador.';
}

/** Aviso curto dentro dos painéis de alerta. */
export function textoNotificacoesBloqueadas(nativo: boolean): string {
  return nativo
    ? 'Notificações bloqueadas. Ative em Configurações do celular > Apps > Cadê Meu Baú > Notificações.'
    : 'Notificações bloqueadas. Ative nas configurações do navegador.';
}

/** Push indisponível: dentro do APK não faz sentido mandar instalar. */
export function textoPushIndisponivel(nativo: boolean): string {
  return nativo
    ? 'Notificação indisponível agora neste aparelho. Tente de novo em instantes.'
    : 'Notificação push indisponível neste aparelho. Instale o app na tela inicial.';
}
