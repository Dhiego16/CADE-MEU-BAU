import React, { useState } from 'react';
import { ThemeTokens } from '../types';
import { TermoId, TERMOS } from '../utils/termos';

interface Props {
  termoId: TermoId;
  aceito: boolean;
  onChange: (aceito: boolean) => void;
  theme: ThemeTokens;
  lightTheme: boolean;
  /** Centraliza aceite e link (tela Minha conta). */
  centralizado?: boolean;
}

/** Aceite do termo de uso e privacidade (LGPD) com o texto completo expansível. */
const TermoPrivacidade: React.FC<Props> = ({ termoId, aceito, onChange, theme, lightTheme, centralizado = false }) => {
  const [aberto, setAberto] = useState(false);
  const termo = TERMOS[termoId];
  const bordaSuave = lightTheme ? 'border-gray-200 bg-gray-50' : 'border-white/10 bg-white/5';

  return (
    <div className={`space-y-2 ${centralizado ? 'flex flex-col items-center text-center' : ''}`}>
      <label className={`flex items-start gap-3 cursor-pointer select-none ${centralizado ? 'justify-center text-center' : ''}`}>
        <input
          type="checkbox"
          checked={aceito}
          onChange={e => onChange(e.target.checked)}
          className="w-5 h-5 mt-0.5 accent-yellow-400 shrink-0"
        />
        <span className={`text-[11px] font-bold leading-relaxed ${theme.subtext}`}>{termo.rotuloAceite}</span>
      </label>
      <button
        type="button"
        onClick={() => setAberto(v => !v)}
        className={`text-[10px] font-black uppercase tracking-widest text-yellow-400 underline underline-offset-2 ${centralizado ? 'mx-auto' : ''}`}
      >
        {aberto ? 'Ocultar o termo' : 'Ler o termo completo'}
      </button>
      {aberto && (
        <div className={`border ${bordaSuave} rounded-2xl p-4 space-y-2 max-h-64 overflow-y-auto w-full ${centralizado ? 'text-center' : ''}`}>
          <p className={`font-black text-[10px] uppercase tracking-widest ${theme.text}`}>{termo.titulo}</p>
          {termo.paragrafos.map((paragrafo, i) => (
            <p key={i} className={`text-[10px] font-bold leading-relaxed ${theme.subtext}`}>{paragrafo}</p>
          ))}
          <p className={`text-[9px] font-bold ${theme.subtext} opacity-60`}>Versão {termo.versao}</p>
        </div>
      )}
    </div>
  );
};

export default TermoPrivacidade;
