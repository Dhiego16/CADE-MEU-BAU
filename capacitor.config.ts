import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.dhiegodev.cademeubau',
  appName: 'Cadê meu Baú?',
  android: {
    // Marcador da versão da casca no user-agent: o site lê daqui a
    // versão instalada (utils/apkUpdate.ts). Tem que ficar dentro do
    // bloco android — fora dele o Capacitor ignora e o marcador nunca
    // chega ao user-agent. Ao lançar casca nova, subir junto com
    // VERSAO_CODIGO em scripts/android_preparar.py e public/apk.json.
    appendUserAgent: 'CadeMeuBauAPK/202612186',
  },
  webDir: 'dist',
  // O APK abre o app publicado no domínio oficial,
  // então horários, mapa, SitPass e APIs relativas funcionam como no site
  // e o conteúdo fica sempre atualizado sem precisar baixar outro APK.
  server: {
    url: 'https://cademeubau.com.br',
    androidScheme: 'https',
  },
  plugins: {
    PushNotifications: {
      // Com o app aberto, o alerta também aparece como notificação.
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
