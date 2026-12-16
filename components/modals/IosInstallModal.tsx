import React from 'react';
import { ThemeTokens } from '../../types';
import { InstallPlatform } from '../../utils/pwaInstall';

interface IosInstallModalProps {
  /** Plataforma detectada (define os passos). */
  platform?: InstallPlatform;
  /** Legado: usado só se platform não vier. */
  isIosDevice?: boolean;
  theme: ThemeTokens;
  onClose: () => void;
  onDismiss: () => void;
}

// Ícone de compartilhar desenhado em SVG (quadrado com seta para cima,
// símbolo clássico do iOS) — sem emoji e sem imagem externa.
const shareIcon = (
  <svg
    width="14"
    height="14"
    viewBox="0 0 14 14"
    fill="none"
    stroke="#facc15"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    role="img"
    aria-label="Compartilhar"
    style={{ display: 'inline-block', verticalAlign: '-2px' }}
  >
    <path d="M7 1v7.5" />
    <path d="M4 3.8 7 1l3 2.8" />
    <path d="M3.5 6H2v7h10V6h-1.5" />
  </svg>
);

const STEPS: Record<InstallPlatform, Array<{ num: number; title: string; desc: React.ReactNode }>> = {
  'iphone-safari': [
    { num: 1, title: 'Toque nos três pontinhos', desc: 'O botão de menu na barra de baixo do Safari, ao lado do endereço do site' },
    { num: 2, title: 'Toque em "Compartilhar"', desc: <>A opção com o ícone {shareIcon} que aparece no menu</> },
    { num: 3, title: 'Role para baixo', desc: 'Procure "Adicionar à Tela de Início"' },
    { num: 4, title: 'Toque em "Adicionar"', desc: 'O app aparecerá na sua tela inicial!' },
  ],
  'ipad-safari': [
    { num: 1, title: 'Toque em Compartilhar', desc: <>O ícone {shareIcon} na barra de ferramentas do Safari, no topo da tela</> },
    { num: 2, title: 'Role para baixo', desc: 'Procure "Adicionar à Tela de Início"' },
    { num: 3, title: 'Toque em "Adicionar"', desc: 'O app aparecerá na sua tela inicial!' },
  ],
  'ios-outro': [
    { num: 1, title: 'Toque em Compartilhar', desc: <>O ícone {shareIcon} ao lado da barra de endereço (ou no menu do navegador)</> },
    { num: 2, title: 'Role para baixo', desc: 'Procure "Adicionar à Tela de Início"' },
    { num: 3, title: 'Toque em "Adicionar"', desc: 'O app aparecerá na sua tela inicial!' },
  ],
  android: [
    { num: 1, title: 'Toque no menu do navegador', desc: 'Os três pontinhos no canto superior direito' },
    { num: 2, title: 'Selecione a opção', desc: '"Instalar app" ou "Adicionar à tela inicial"' },
    { num: 3, title: 'Confirme a instalação', desc: 'Pronto! O ícone aparece na sua tela inicial!' },
  ],
  'desktop-chromium': [
    { num: 1, title: 'Clique em instalar', desc: 'O ícone de instalar no canto direito da barra de endereço (ou no menu de três pontinhos)' },
    { num: 2, title: 'Selecione a opção', desc: '"Instalar Cadê Meu Baú..."' },
    { num: 3, title: 'Confirme a instalação', desc: 'Pronto! O app abre como programa, com ícone próprio!' },
  ],
  'desktop-safari': [
    { num: 1, title: 'Abra o menu Arquivo', desc: 'Na barra de menus do Safari, no topo da tela' },
    { num: 2, title: 'Selecione a opção', desc: '"Adicionar ao Dock..."' },
    { num: 3, title: 'Clique em "Adicionar"', desc: 'Pronto! O app fica no Dock, com ícone próprio!' },
  ],
  'desktop-outro': [
    { num: 1, title: 'Abra no Chrome ou Edge', desc: 'Este navegador não instala aplicativos da web' },
    { num: 2, title: 'Clique em instalar', desc: 'O ícone de instalar no canto direito da barra de endereço' },
    { num: 3, title: 'Confirme a instalação', desc: 'Pronto! O app abre como programa, com ícone próprio!' },
  ],
};

const IosInstallModal: React.FC<IosInstallModalProps> = ({ platform, isIosDevice, theme, onClose, onDismiss }) => {
  const steps = STEPS[platform ?? (isIosDevice ? 'iphone-safari' : 'android')];

  return (
    <div
      className="fixed inset-0 bg-black/90 z-[100] flex items-end justify-center p-4"
      onClick={onClose}
    >
      <div
        className={`${theme.card} border w-full max-w-sm rounded-[2rem] p-6 space-y-5`}
        onClick={e => e.stopPropagation()}
        style={{ animation: 'slideUp 0.3s ease-out' }}
      >
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-black uppercase tracking-widest text-yellow-400">Como instalar</p>
          <button onClick={onClose} className="p-1 active:scale-95" aria-label="Fechar">
            <img src="/fechar.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} />
          </button>
        </div>

        <div className="space-y-3">
          {steps.map(step => (
            <div key={step.num} className={`flex items-start gap-3 ${theme.card} border rounded-2xl p-3`}>
              <span className="w-8 h-8 shrink-0 rounded-full bg-yellow-400 text-black font-black text-sm flex items-center justify-center">{step.num}</span>
              <div>
                <p className="font-black text-[11px] uppercase tracking-wide">{step.title}</p>
                <p className={`text-[9px] ${theme.subtext} font-bold mt-0.5`}>{step.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <button
          onClick={() => { onClose(); onDismiss(); }}
          className="w-full bg-yellow-400 text-black py-4 rounded-2xl font-black text-xs uppercase tracking-widest"
        >
          Entendi!
        </button>
      </div>
    </div>
  );
};

export default IosInstallModal;
