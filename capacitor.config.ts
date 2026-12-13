import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.dhiegodev.cademeubau',
  appName: 'Cadê meu Baú?',
  webDir: 'dist',
  // Protótipo inicial: mantém as APIs relativas funcionando no app Android.
  // Antes do lançamento, vamos validar a experiência e migrar para bundle local + API base explícita.
  server: {
    url: 'https://cademeubau.vercel.app',
    androidScheme: 'https',
  },
};

export default config;
