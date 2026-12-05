import React from 'react';
import type { ThemeTokens } from '../types';

interface ConsentBannerProps {
  theme: ThemeTokens;
  lightTheme: boolean;
  onAccept: () => void;
  onRefuse: () => void;
  onShowPrivacy: () => void;
}

// Banner de consentimento (LGPD): aparece na primeira abertura até o usuário
// escolher. Recusar não muda nada no app — só impede qualquer envio ao GA4.
const ConsentBanner: React.FC<ConsentBannerProps> = ({ theme, lightTheme, onAccept, onRefuse, onShowPrivacy }) => {
  return (
    <div
      className="fixed inset-x-0 z-[60] flex justify-center px-4"
      style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 84px)' }}
      role="dialog"
      aria-label="Cookies e privacidade"
    >
      <div className={`w-full max-w-md rounded-3xl border p-4 shadow-2xl ${theme.card}`}>
        <p className={`text-sm font-bold leading-snug ${theme.text}`}>
          A gente usa medição anônima pra entender como o app é usado e melhorar o serviço.
        </p>
        <p className={`mt-1 text-xs leading-relaxed ${theme.subtext}`}>
          Você pode aceitar ou recusar — recusar não muda nada no app.{' '}
          <button
            type="button"
            onClick={onShowPrivacy}
            className="font-bold text-yellow-500 underline underline-offset-2"
          >
            Política de Privacidade
          </button>
        </p>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={onRefuse}
            className={`flex-1 rounded-2xl border py-3 text-xs font-black uppercase tracking-widest active:scale-95 transition-transform ${
              lightTheme ? 'border-gray-300 text-gray-700' : 'border-white/20 text-white/80'
            }`}
          >
            Recusar
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="flex-1 rounded-2xl bg-yellow-400 py-3 text-xs font-black uppercase tracking-widest text-black active:scale-95 transition-transform"
          >
            Aceitar
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConsentBanner;
