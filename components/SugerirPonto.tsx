import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ThemeTokens } from '../types';
import { haptic } from '../utils';
import { avisar } from '../utils/popup';
import {
  enviarSugestao,
  normalizarNumeroPonto,
  validarSugestao,
} from '../utils/sugerirPonto';
import PONTOS_DATA from '../pontos.json';

// Números que já estão na base: sugerir um deles é duplicata.
const IDS_EXISTENTES = new Set(
  (PONTOS_DATA as Array<{ id: string }>).map(p => p.id),
);

type EstadoGps =
  | { tipo: 'capturando' }
  | { tipo: 'ok'; lat: number; lng: number }
  | { tipo: 'erro'; mensagem: string };

/**
 * Botão "Sugerir um ponto" (aba Busca) + formulário em sheet próprio.
 * Contribuição da comunidade para expandir a base de pontos: número da
 * placa + localização do aparelho, sem exigir conta. A sugestão vai
 * para a fila de moderação no Worker (ver utils/sugerirPonto.ts).
 */
const SugerirPonto: React.FC<{
  theme: ThemeTokens;
  lightTheme: boolean;
  /** Número já pesquisado (ponto não cadastrado no ao vivo): entra preenchido. */
  numeroInicial?: string;
  /** GPS já capturado (localização atual): entra como localização da sugestão. */
  gpsInicial?: { lat: number; lng: number } | null;
  /** Botão pequeno, para usar dentro do aviso do mapa ao vivo. */
  compacto?: boolean;
}> = ({
  theme, lightTheme, numeroInicial, gpsInicial, compacto,
}) => {
  const [aberto, setAberto] = useState(false);
  const [numero, setNumero] = useState('');
  const [referencia, setReferencia] = useState('');
  const [gps, setGps] = useState<EstadoGps>({ tipo: 'capturando' });
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const abertoRef = useRef(false);

  const capturarGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGps({ tipo: 'erro', mensagem: 'GPS não disponível neste aparelho.' });
      return;
    }
    setGps({ tipo: 'capturando' });
    navigator.geolocation.getCurrentPosition(
      pos => {
        if (abertoRef.current) {
          setGps({ tipo: 'ok', lat: pos.coords.latitude, lng: pos.coords.longitude });
        }
      },
      () => {
        if (abertoRef.current) {
          setGps({
            tipo: 'erro',
            mensagem: 'Não conseguimos sua localização. Libere a permissão de localização e tente de novo, estando perto do ponto.',
          });
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  }, []);

  const abrir = () => {
    haptic(30);
    abertoRef.current = true;
    setAberto(true);
    setErroEnvio(null);
    if (numeroInicial) setNumero(numeroInicial.replace(/\D/g, '').slice(0, 5));
    if (gpsInicial) {
      setGps({ tipo: 'ok', lat: gpsInicial.lat, lng: gpsInicial.lng });
    } else {
      capturarGps();
    }
  };

  const fechar = useCallback(() => {
    abertoRef.current = false;
    setAberto(false);
  }, []);

  useEffect(() => () => { abertoRef.current = false; }, []);

  // Duplicata é detectada ao digitar, antes de tentar enviar.
  const numeroNormalizado = normalizarNumeroPonto(numero);
  const jaExiste = !!numeroNormalizado && IDS_EXISTENTES.has(numeroNormalizado);

  const validacao = useMemo(
    () => validarSugestao(
      {
        numero,
        lat: gps.tipo === 'ok' ? gps.lat : undefined,
        lng: gps.tipo === 'ok' ? gps.lng : undefined,
        referencia,
      },
      IDS_EXISTENTES,
    ),
    [numero, gps, referencia],
  );

  const enviar = async () => {
    if (!validacao.ok || enviando) return;
    setEnviando(true);
    setErroEnvio(null);
    const resultado = await enviarSugestao(validacao.dados);
    setEnviando(false);
    if (resultado.ok) {
      fechar();
      setNumero('');
      setReferencia('');
      await avisar(
        'Sua sugestão foi enviada e vai passar por uma conferência antes de entrar no app. Obrigado por ajudar a melhorar o Cadê Meu Baú!',
        'Ponto sugerido',
      );
    } else {
      setErroEnvio(resultado.erro ?? 'Não foi possível enviar agora. Tente novamente.');
    }
  };

  return (
    <>
      {compacto ? (
        <button
          onClick={abrir}
          className="shrink-0 bg-yellow-400 text-black rounded-full px-3 py-1.5 text-[9px] font-black uppercase tracking-widest active:scale-95 transition-transform"
        >
          Sugerir este ponto
        </button>
      ) : (
      <button
        onClick={abrir}
        className={`w-full ${theme.card} border border-dashed rounded-2xl px-4 py-4 flex items-center gap-3 active:scale-95 transition-all hover:border-yellow-400/50`}
      >
        <div className="w-10 h-10 rounded-xl bg-yellow-400/10 border border-yellow-400/20 flex items-center justify-center shrink-0">
          <img src="/ponto.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} />
        </div>
        <div className="flex-1 text-left">
          <p className="font-black text-[11px] text-yellow-400 uppercase tracking-widest">
            Sugerir um ponto
          </p>
          <p className={`text-[9px] font-bold mt-0.5 ${theme.subtext}`}>
            Seu ponto não está no app? Ajude a adicionar
          </p>
        </div>
        <span className="text-yellow-400 font-black text-lg shrink-0">›</span>
      </button>
      )}

      {aberto && (
        <div
          className="fixed inset-0 z-[180] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={fechar}
          role="dialog"
          aria-modal="true"
          aria-label="Sugerir um ponto"
        >
          <div
            className={`${theme.card} border rounded-[2rem] p-5 w-full max-w-sm space-y-4 max-h-[85vh] overflow-y-auto`}
            style={{ animation: 'slideUp 0.25s ease-out' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <p className={`font-black text-sm uppercase tracking-widest ${theme.text}`}>
                Sugerir um ponto
              </p>
              <button
                onClick={fechar}
                className={`w-8 h-8 rounded-full border ${lightTheme ? 'border-gray-200' : 'border-white/10'} ${theme.subtext} active:scale-90 transition-transform flex items-center justify-center`}
                aria-label="Fechar"
              >
                <img src="/fechar.png" alt="" style={{ width: 14, height: 14, objectFit: 'contain' }} />
              </button>
            </div>

            <p className={`text-[11px] font-bold leading-relaxed ${theme.subtext}`}>
              Está perto de um ponto que não aparece no app? Informe o número
              da placa que a gente confere e adiciona.
            </p>

            <div className="relative">
              <span className={`absolute left-4 top-2 text-[8px] font-black ${theme.subtext} uppercase pointer-events-none`}>
                Número do ponto (na placa)
              </span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="Ex: 31700"
                value={numero}
                maxLength={5}
                onChange={e => setNumero(e.target.value.replace(/\D/g, ''))}
                className={`w-full ${theme.input} border rounded-2xl px-4 pt-6 pb-3 font-black outline-none focus:border-yellow-400 transition-all placeholder:text-slate-700 text-xl`}
              />
            </div>
            {jaExiste && (
              <p className="text-[11px] font-bold text-yellow-400 leading-relaxed">
                O ponto {numeroNormalizado} já está no app. Obrigado mesmo assim!
              </p>
            )}

            <div className={`border rounded-2xl px-4 py-3 flex items-center gap-3 ${lightTheme ? 'border-gray-200' : 'border-white/10'}`}>
              <img src="/localizacao.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} className="shrink-0" />
              <div className="flex-1 min-w-0">
                <p className={`text-[8px] font-black ${theme.subtext} uppercase tracking-widest`}>
                  Localização do ponto
                </p>
                {gps.tipo === 'capturando' && (
                  <p className={`text-[11px] font-bold ${theme.subtext}`}>Capturando pelo GPS...</p>
                )}
                {gps.tipo === 'ok' && (
                  <p className={`text-[11px] font-black ${theme.text}`}>
                    {gps.lat.toFixed(6)}, {gps.lng.toFixed(6)}
                  </p>
                )}
                {gps.tipo === 'erro' && (
                  <p className="text-[11px] font-bold text-red-400 leading-relaxed">{gps.mensagem}</p>
                )}
              </div>
              {gps.tipo !== 'capturando' && (
                <button
                  onClick={capturarGps}
                  className="shrink-0 text-[9px] font-black uppercase tracking-widest text-yellow-400 underline active:scale-95 transition-transform"
                >
                  {gps.tipo === 'ok' ? 'Atualizar' : 'Tentar de novo'}
                </button>
              )}
            </div>

            <div className="relative">
              <span className={`absolute left-4 top-2 text-[8px] font-black ${theme.subtext} uppercase pointer-events-none`}>
                Rua / referência (opcional)
              </span>
              <input
                type="text"
                placeholder="Ex: Av. Dom Emanuel, em frente à farmácia"
                value={referencia}
                maxLength={80}
                onChange={e => setReferencia(e.target.value)}
                className={`w-full ${theme.input} border rounded-2xl px-4 pt-6 pb-3 font-bold outline-none focus:border-yellow-400 transition-all placeholder:text-slate-700 text-sm`}
              />
            </div>

            <p className={`text-[10px] font-bold leading-relaxed ${theme.subtext}`}>
              A localização enviada é a do ponto sugerido, capturada agora pelo
              seu aparelho, e será usada só para melhorar o app. Nenhuma conta
              é necessária.
            </p>

            {erroEnvio && (
              <p className="text-[11px] font-bold text-red-400 leading-relaxed">{erroEnvio}</p>
            )}

            <button
              onClick={enviar}
              disabled={!validacao.ok || enviando}
              className="w-full bg-yellow-400 text-black py-4 rounded-2xl font-black btn-active uppercase text-sm tracking-[0.2em] shadow-[0_10px_30px_rgba(251,191,36,0.3)] disabled:opacity-50 transition-all"
            >
              {enviando ? 'Enviando...' : 'Enviar sugestão'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default SugerirPonto;
