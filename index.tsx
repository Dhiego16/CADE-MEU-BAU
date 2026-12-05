import React from 'react';
import './index.css';
import ReactDOM from 'react-dom/client';
import App from './App';
import { Analytics } from '@vercel/analytics/react';
import ErrorBoundary from './components/ErrorBoundary';
import { applyOptOutFromUrl, isOptedOut, markFirstOpen } from './utils/analytics';
import { initGA } from './utils/ga4';

// Antes de montar o app: liga/desliga "não contar minhas visitas" e conta aparelho novo
applyOptOutFromUrl();
markFirstOpen();
// GA4 com Consent Mode v2: sem Measurement ID não carrega nada; com ID,
// define o consentimento padrão negado e só baixa o script se já aceitaram.
initGA();

const mountApp = () => {
  const rootElement = document.getElementById('root');
  if (!rootElement) return;

  try {
    const root = ReactDOM.createRoot(rootElement);
    root.render(
      <React.StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
        <Analytics beforeSend={(event) => (isOptedOut() ? null : event)} />
      </React.StrictMode>
    );
  } catch (error) {
    console.error("Erro ao renderizar App:", error);
    rootElement.innerHTML = `<div style="color: white; padding: 20px; font-family: sans-serif;">
      <h1>Ops! Algo deu errado.</h1>
      <pre>${error instanceof Error ? error.message : 'Erro desconhecido'}</pre>
    </div>`;
  }
};

mountApp();
