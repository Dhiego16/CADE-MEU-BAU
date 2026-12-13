import React from 'react';
import { ThemeTokens } from '../types';
import { CloudSync } from '../hooks/useCloudSync';
import { SitpassVault } from '../hooks/useSitpassVault';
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
const AccountPanel: React.FC<Props> = ({ cloud, vault, theme, lightTheme, onClose }) => (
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
    </div>
  </div>
);

export default AccountPanel;
