import React from 'react';
import { ThemeTokens } from '../../types';

interface RouteTabProps {
  theme: ThemeTokens;
  lightTheme: boolean;
}

// Aba Rota em manutenção (pedido do Dhiego em 19/12/2026): o mapa do
// planejador estava feio, com a linha sobrepondo as ruas. Tela simples
// até a melhoria ficar pronta; o planejador volta restaurando este
// arquivo do histórico. Modo Viagem e as outras abas não mudam.
const RouteTab: React.FC<RouteTabProps> = ({ theme }) => (
  <div className="flex flex-col items-center text-center pt-10">
    <div className={`${theme.card} border rounded-3xl px-8 py-10 flex flex-col items-center gap-3 w-full max-w-sm`}>
      <img src="/rota.svg" alt="" style={{ width: 56, height: 56, objectFit: 'contain' }} />
      <h2 className={`font-black text-lg ${theme.text}`}>Rota</h2>
      <p className={`text-sm font-bold ${theme.subtext}`}>Em manutenção. Voltamos já.</p>
    </div>
  </div>
);

export default RouteTab;
