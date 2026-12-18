import React, { useEffect, useState } from 'react';
import { ThemeTokens } from '../types';
import { CloudSync } from '../hooks/useCloudSync';
import { haptic } from '../utils';
import { termoJaAceito, registrarAceite } from '../utils/termos';
import TermoPrivacidade from './TermoPrivacidade';
import { confirmar } from '../utils/popup';
import { fotoContaUrl } from '../utils/avatar';

interface CloudSyncCardProps {
  cloud: CloudSync;
  theme: ThemeTokens;
  lightTheme: boolean;
}

const ago = (t: number | null): string => {
  if (!t) return '';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 10) return 'agora';
  if (s < 60) return `há ${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)} h`;
};

const CloudSyncCard: React.FC<CloudSyncCardProps> = ({ cloud, theme, lightTheme }) => {
  const [, setTick] = useState(0);
  const [termoAceito, setTermoAceito] = useState<boolean>(() => termoJaAceito('conta'));
  const [menuAberto, setMenuAberto] = useState(false);
  const [fotoFalhou, setFotoFalhou] = useState(false);
  useEffect(() => { setFotoFalhou(false); }, [cloud.user?.photo]);
  useEffect(() => {
    if (!cloud.user) return;
    const id = setInterval(() => setTick(t => t + 1), 15000);
    return () => clearInterval(id);
  }, [cloud.user]);

  if (!cloud.configured) return null;

  const border = lightTheme ? 'border-gray-200' : 'border-white/10';

  if (!cloud.user) {
    return (
      <div className={`${theme.card} border ${border} rounded-2xl p-4 space-y-3`}>
        <div className="flex items-center gap-3">
          <span className="text-2xl" aria-hidden>☁️</span>
          <div className="flex-1 min-w-0">
            <p className="font-black text-[10px] uppercase tracking-widest">Guarde seus favoritos na nuvem</p>
            <p className={`text-[9px] font-bold mt-1 leading-relaxed ${theme.subtext}`}>
              Entre com o Google para ter favoritos, trajetos e cartões em qualquer aparelho.
            </p>
            {cloud.status === 'error' && (
              <p className="text-[9px] font-bold mt-1 text-red-400">Não foi possível entrar. Tente de novo.</p>
            )}
          </div>
        </div>
        <TermoPrivacidade termoId="conta" aceito={termoAceito} onChange={setTermoAceito} theme={theme} lightTheme={lightTheme} />
        <button
          onClick={() => { haptic(30); registrarAceite('conta'); void cloud.signIn(); }}
          disabled={cloud.busy || !termoAceito}
          className="w-full bg-yellow-400 text-black font-black text-[9px] uppercase tracking-widest px-3 py-3 rounded-xl active:scale-95 transition-transform disabled:opacity-50"
        >
          {cloud.busy ? 'Abrindo…' : 'Entrar com Google'}
        </button>
      </div>
    );
  }

  const first = (cloud.user.name || cloud.user.email).split(' ')[0];
  const statusText =
    cloud.status === 'syncing' ? 'Sincronizando…'
    : cloud.status === 'error' ? 'Falha ao sincronizar'
    : `Sincronizado ${ago(cloud.lastSyncAt)}`.trim();

  const fotoUrl = fotoContaUrl(cloud.user.photo);
  const avatar = fotoUrl && !fotoFalhou ? (
    <img src={fotoUrl} alt="" referrerPolicy="no-referrer" onError={() => setFotoFalhou(true)} className="w-9 h-9 rounded-full shrink-0 object-cover" />
  ) : (
    <span className="w-9 h-9 rounded-full bg-yellow-400 text-black font-black flex items-center justify-center shrink-0">
      {first.charAt(0).toUpperCase()}
    </span>
  );

  // Logado: sem botões na tela — tocar na foto/nome abre as opções da conta.
  return (
    <>
      <button
        onClick={() => { haptic(20); setMenuAberto(true); }}
        className={`${theme.card} border ${border} rounded-2xl p-3 w-full flex items-center gap-3 text-left active:scale-[0.99] transition-transform`}
        aria-label="Opções da conta"
      >
        {avatar}
        <div className="flex-1 min-w-0">
          <p className="font-black text-[10px] uppercase tracking-widest truncate">{first}</p>
          <p className={`text-[9px] font-bold mt-0.5 ${cloud.status === 'error' ? 'text-red-400' : theme.subtext}`}>
            ☁️ {statusText}
          </p>
        </div>
        <span className={`text-sm font-black ${theme.subtext} shrink-0`} aria-hidden>›</span>
      </button>

      {menuAberto && (
        <div
          className="fixed inset-0 z-[190] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setMenuAberto(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Opções da conta"
        >
          <div
            className={`${theme.card} border rounded-[2rem] p-6 w-full max-w-sm space-y-4`}
            style={{ animation: 'slideUp 0.25s ease-out' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              {avatar}
              <div className="flex-1 min-w-0">
                <p className="font-black text-[11px] uppercase tracking-widest truncate">{cloud.user.name || first}</p>
                <p className={`text-[10px] font-bold truncate ${theme.subtext}`}>{cloud.user.email}</p>
                <p className={`text-[9px] font-bold mt-0.5 ${cloud.status === 'error' ? 'text-red-400' : theme.subtext}`}>
                  ☁️ {statusText}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {cloud.status === 'error' && (
                <button
                  onClick={() => { haptic(30); setMenuAberto(false); cloud.retry(); }}
                  className={`w-full border ${border} ${theme.text} py-3.5 rounded-2xl font-black btn-active uppercase text-[10px] tracking-[0.2em] transition-all`}
                >
                  Tentar sincronizar de novo
                </button>
              )}
              <button
                onClick={() => { haptic(30); setMenuAberto(false); void cloud.signOut(); }}
                className={`w-full border ${border} ${theme.text} py-3.5 rounded-2xl font-black btn-active uppercase text-[10px] tracking-[0.2em] transition-all`}
              >
                Sair da conta
              </button>
              <button
                onClick={async () => {
                  haptic(30);
                  setMenuAberto(false);
                  const ok = await confirmar({
                    titulo: 'Apagar dados da nuvem',
                    mensagem: 'Apagar favoritos, trajetos e o cofre guardados na nuvem e sair da conta? Os dados continuam neste aparelho.',
                    textoConfirmar: 'Apagar',
                    perigo: true,
                  });
                  if (ok) void cloud.deleteCloudData();
                }}
                disabled={cloud.busy}
                className="w-full border border-red-500/40 text-red-400 py-3.5 rounded-2xl font-black btn-active uppercase text-[10px] tracking-[0.2em] transition-all disabled:opacity-50"
              >
                Apagar dados da nuvem
              </button>
              <button
                onClick={() => setMenuAberto(false)}
                className={`w-full py-2 text-[10px] font-black uppercase tracking-widest ${theme.subtext}`}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default CloudSyncCard;
