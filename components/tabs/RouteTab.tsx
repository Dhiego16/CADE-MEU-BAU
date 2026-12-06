import React, { useEffect, useState } from 'react';
import { ThemeTokens } from '../../types';
import StopSearchAutocomplete from '../StopSearchAutocomplete';
import RouteMap from '../RouteMap';
import { useRoutePlanner, type OpcaoRotaViva } from '../../hooks/useRoutePlanner';
import { GRAFO_INFO, formatarLinha, getPonto } from '../../utils/planejador';

interface RouteTabProps {
  theme: ThemeTokens;
  lightTheme: boolean;
}

function nomePonto(id: string): string {
  const p = getPonto(id);
  return p ? p.nome.replace(/\s*\(\d+\)$/, '') : `Ponto ${id}`;
}

function esperaTexto(esperaMin: number | null): string {
  if (esperaMin === null) return 'sem previsão agora';
  if (esperaMin === 0) return 'saindo agora';
  return `em ${esperaMin} min`;
}

function dataLevantamento(): string {
  try {
    return new Date(GRAFO_INFO.geradoEm).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

const RouteTab: React.FC<RouteTabProps> = ({ theme, lightTheme }) => {
  const planner = useRoutePlanner();
  const { origem, destino, opcoes, isLoading, erro, locStatus } = planner;
  const podeBuscar = Boolean(planner.origemId && planner.destinoId) && !isLoading;
  // Opção selecionada (a do mapa). Volta para a melhor opção a cada nova busca.
  const [selecionada, setSelecionada] = useState(0);
  useEffect(() => { setSelecionada(0); }, [opcoes]);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className={`font-black text-lg ${theme.text}`}>Planejar rota</h2>
        <p className={`text-[11px] font-bold ${theme.subtext} mt-0.5`}>
          De onde você sai e pra onde vai — com até uma baldeação.
        </p>
      </div>

      {/* Origem */}
      <div>
        <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} mb-1.5`}>
          De onde você sai
        </p>
        {origem ? (
          <div className={`${theme.card} border rounded-2xl px-4 py-3 flex items-center gap-3`}>
            <img src="/ponto.png" alt="" style={{ width: 18, height: 18, objectFit: 'contain' }} />
            <div className="min-w-0 flex-1">
              <p className={`font-black text-[13px] uppercase truncate ${theme.destText}`}>{nomePonto(origem.id)}</p>
              <p className={`text-[10px] font-bold ${theme.subtext}`}>Ponto nº {origem.id}</p>
            </div>
            <button
              onClick={() => planner.setOrigemId(null)}
              className="text-slate-500 text-lg leading-none shrink-0"
              aria-label="Trocar ponto de partida"
            >
              ×
            </button>
          </div>
        ) : (
          <>
            <StopSearchAutocomplete
              theme={theme}
              lightTheme={lightTheme}
              placeholder="Buscar ponto de partida..."
              onSelectStop={(id) => planner.setOrigemId(id)}
            />
            <button
              onClick={planner.usarMinhaLocalizacao}
              disabled={locStatus === 'buscando'}
              className="mt-2 text-[10px] font-black uppercase tracking-widest text-yellow-400 underline disabled:opacity-50"
            >
              {locStatus === 'buscando' ? 'Buscando sua localização...' : '📍 Usar minha localização'}
            </button>
            {locStatus === 'negado' && (
              <p className={`text-[10px] font-bold ${theme.subtext} mt-1`}>
                Não consegui sua localização. Permita o acesso ou busque o ponto acima.
              </p>
            )}
            {locStatus === 'sem-ponto' && (
              <p className={`text-[10px] font-bold ${theme.subtext} mt-1`}>
                Não achei nenhum ponto a até 2 km de você. Busque o ponto de partida acima.
              </p>
            )}
          </>
        )}
      </div>

      {/* Trocar origem/destino */}
      <div className="flex justify-center -my-1">
        <button
          onClick={planner.trocar}
          disabled={!planner.origemId && !planner.destinoId}
          className={`${theme.card} border rounded-full w-9 h-9 flex items-center justify-center text-yellow-400 font-black disabled:opacity-40`}
          aria-label="Trocar origem e destino"
        >
          ⇅
        </button>
      </div>

      {/* Destino */}
      <div>
        <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} mb-1.5`}>
          Para onde você vai
        </p>
        {destino ? (
          <div className={`${theme.card} border rounded-2xl px-4 py-3 flex items-center gap-3`}>
            <img src="/ponto.png" alt="" style={{ width: 18, height: 18, objectFit: 'contain' }} />
            <div className="min-w-0 flex-1">
              <p className={`font-black text-[13px] uppercase truncate ${theme.destText}`}>{nomePonto(destino.id)}</p>
              <p className={`text-[10px] font-bold ${theme.subtext}`}>Ponto nº {destino.id}</p>
            </div>
            <button
              onClick={() => planner.setDestinoId(null)}
              className="text-slate-500 text-lg leading-none shrink-0"
              aria-label="Trocar ponto de destino"
            >
              ×
            </button>
          </div>
        ) : (
          <StopSearchAutocomplete
            theme={theme}
            lightTheme={lightTheme}
            placeholder="Buscar ponto de destino..."
            onSelectStop={(id) => planner.setDestinoId(id)}
          />
        )}
      </div>

      <button
        onClick={planner.buscar}
        disabled={!podeBuscar}
        className="w-full bg-yellow-400 text-black py-4 rounded-2xl font-black btn-active uppercase text-sm tracking-[0.2em] shadow-[0_10px_30px_rgba(251,191,36,0.3)] disabled:opacity-50 transition-all"
      >
        {isLoading ? 'Buscando rotas...' : 'Buscar rota'}
      </button>

      {erro && (
        <p className="text-[11px] font-bold text-red-400 text-center">{erro}</p>
      )}

      {/* Resultados */}
      {opcoes && opcoes.length === 0 && (
        <div className={`${theme.card} border rounded-2xl px-4 py-5 text-center`}>
          <p className={`font-black text-[13px] ${theme.text}`}>Nenhuma rota encontrada</p>
          <p className={`text-[11px] font-bold ${theme.subtext} mt-1`}>
            Não achei ligação de ônibus entre esses dois pontos no levantamento atual.
            Pode ser uma linha fora de horário ou um trecho sem cobertura — tente
            outro ponto de partida ou de destino.
          </p>
        </div>
      )}

      {opcoes && opcoes.length > 0 && (
        <div className="flex flex-col gap-3">
          <RouteMap
            opcao={opcoes[selecionada]}
            userLoc={planner.userLoc}
            theme={theme}
            lightTheme={lightTheme}
          />
          {opcoes.map((opcao: OpcaoRotaViva, i: number) => (
            <div
              key={`${opcao.linhas.join('-')}-${i}`}
              onClick={() => setSelecionada(i)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSelecionada(i); }}
              className={`${theme.card} border rounded-2xl px-4 py-4 cursor-pointer ${
                i === selecionada ? 'ring-2 ring-yellow-400' : ''
              }`}
            >
              <div className="flex items-center gap-2 flex-wrap">
                {opcao.linhas.map((linha) => (
                  <span
                    key={linha}
                    className="bg-yellow-400 text-black font-black text-[13px] px-2.5 py-1 rounded-lg"
                  >
                    {formatarLinha(linha)}
                  </span>
                ))}
                <span
                  className={`text-[9px] font-black uppercase tracking-widest px-2 py-1 rounded-full ${
                    opcao.tipo === 'direta'
                      ? 'bg-emerald-400/15 text-emerald-400'
                      : 'bg-yellow-400/15 text-yellow-400'
                  }`}
                >
                  {opcao.tipo === 'direta' ? 'Direta' : '1 baldeação'}
                </span>
                <span className={`ml-auto font-black text-[13px] ${theme.text}`}>
                  ~{opcao.totalMin} min
                </span>
              </div>

              <div className={`mt-3 text-[12px] font-bold ${theme.text} leading-relaxed`}>
                <p>🚌 {nomePonto(opcao.embarque.id)}</p>
                {opcao.baldeacao && (
                  <p className="pl-5 text-yellow-400">↓ troca em {nomePonto(opcao.baldeacao.id)}</p>
                )}
                <p>📍 {nomePonto(opcao.desembarque.id)}</p>
              </div>

              <div className={`mt-2 pt-2 border-t ${lightTheme ? 'border-gray-100' : 'border-white/5'} flex flex-col gap-1`}>
                {opcao.caminhadaMin > 0 && (
                  <p className={`text-[11px] font-bold ${theme.subtext}`}>
                    🚶 ~{opcao.caminhadaMin} min a pé até o ponto
                  </p>
                )}
                <p className={`text-[11px] font-bold ${theme.subtext}`}>
                  Próxima saída da {formatarLinha(opcao.linhas[0])}: {esperaTexto(opcao.esperaMin)}
                  {opcao.sentido ? ` · sentido ${opcao.sentido}` : ''}
                </p>
                {opcao.tipo === 'baldeacao' && (
                  <p className={`text-[11px] font-bold ${theme.subtext}`}>
                    Troca para a {formatarLinha(opcao.linhas[1])}: {esperaTexto(opcao.trocaEsperaMin)}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Nota honesta sobre a cobertura */}
      <p className={`text-[10px] font-bold ${theme.subtext} text-center leading-relaxed`}>
        Rotas com base no levantamento de {dataLevantamento()} — {GRAFO_INFO.totalLinhas} linhas em{' '}
        {GRAFO_INFO.pontosComLinhas} de {GRAFO_INFO.totalPontos} pontos. Linhas fora de horário
        podem não aparecer. Os tempos são estimativas: confira o sentido no letreiro do ônibus.
      </p>

      {opcoes && opcoes.length > 0 && (
        <button
          onClick={planner.limpar}
          className="text-[10px] font-black uppercase tracking-widest text-yellow-400 underline self-center"
        >
          Limpar e planejar outra rota
        </button>
      )}
    </div>
  );
};

export default RouteTab;
