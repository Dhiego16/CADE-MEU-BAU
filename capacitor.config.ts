import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.dhiegodev.cademeubau',
  appName: 'Cadê meu Baú?',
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
