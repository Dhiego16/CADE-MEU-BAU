import React, { useState } from 'react';
import { ThemeTokens } from '../types';
import { CloudSync } from '../hooks/useCloudSync';
import { SitpassVault } from '../hooks/useSitpassVault';
import { isOptedOut, setOptOut } from '../utils/analytics';
import CloudSyncCard from './CloudSyncCard';
import SitpassVaultCard from './SitpassVaultCard';

interface Props {
  cloud: CloudSync;
  vault: SitpassVault;
  theme: ThemeTokens;
  lightTheme: boolean;
  onClose: () => void;
}

/**
 * Painel da conta (botão de perfil no topo): informações da conta Google
 * e o formulário do cofre do SitPass, num lugar só.
 */
const AccountPanel: React.FC<Props> = ({ cloud, vault, theme, lightTheme, onClose }) => {
  const [semContar, setSemContar] = useState<boolean>(() => isOptedOut());

  const alternarSemContar = () => {
    const novo = !semContar;
    setOptOut(novo);
    setSemContar(novo);
  };

  return (
  <div
    className="fixed inset-0 z-[180] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4"
    onClick={onClose}
    role="dialog"
    aria-modal="true"
    aria-label="Minha conta"
  >
    <div
      className={`${theme.card} border rounded-[2rem] p-5 w-full max-w-sm space-y-4 max-h-[85vh] overflow-y-auto`}
      style={{ animation: 'slideUp 0.25s ease-out' }}
      onClick={e => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-3">
        <p className={`font-black text-sm uppercase tracking-widest ${theme.text}`}>Minha conta</p>
        <button
          onClick={onClose}
          className={`w-8 h-8 rounded-full border ${lightTheme ? 'border-gray-200' : 'border-white/10'} ${theme.subtext} font-black active:scale-90 transition-transform`}
          aria-label="Fechar"
        >
          ✕
        </button>
      </div>

      <CloudSyncCard cloud={cloud} theme={theme} lightTheme={lightTheme} />
      {/* Sem login, o card da conta já cobre a entrada; o cofre aparece depois de entrar. */}
      {cloud.user && <SitpassVaultCard vault={vault} cloud={cloud} theme={theme} lightTheme={lightTheme} />}

      {/* Não contar minhas visitas: no PWA instalado não dá pra abrir ?semcontar=1,
          então o interruptor fica aqui. Vale só neste aparelho. */}
      <div className={`flex items-start justify-between gap-3 border-t pt-4 ${lightTheme ? 'border-gray-100' : 'border-white/5'}`}>
        <div>
          <p className={`font-bold text-sm ${theme.text}`}>Não contar minhas visitas neste aparelho</p>
          <p className={`text-xs mt-1 ${theme.subtext}`}>
            Pra quem testa e divulga o app não inflar as estatísticas de uso.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={semContar}
          aria-label="Não contar minhas visitas neste aparelho"
          onClick={alternarSemContar}
          className={`shrink-0 w-11 h-6 rounded-full p-0.5 transition-colors active:scale-95 ${semContar ? 'bg-yellow-400' : (lightTheme ? 'bg-gray-300' : 'bg-slate-700')}`}
        >
          <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${semContar ? 'translate-x-5' : 'translate-x-0'}`} />
        </button>
      </div>
    </div>
  </div>
  );
};

export default AccountPanel;
