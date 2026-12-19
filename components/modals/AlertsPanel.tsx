import React, { useRef, useState } from 'react';
import { ThemeTokens } from '../../types';
import { RecurringAlert, WEEKDAYS, ALL_DAYS } from '../../hooks/useRecurringAlerts';
import PONTOS_DATA from '../../pontos.json';
import { findExtraStop } from '../../utils/pontosExtras';
import {
  ehAppNativo,
  textoNotificacoesBloqueadas,
  textoPermissaoNegada,
  textoPushIndisponivel,
} from '../../utils/permissaoNotificacao';

interface AlertsPanelProps {
  theme: ThemeTokens;
  notifPermission: NotificationPermission;
  activeAlerts: Record<string, number>;
  recurringAlerts: RecurringAlert[];
  /** Ponto da busca atual — pré-preenche o campo ao abrir o painel. */
  initialStopId?: string;
  onRemoveAlert: (lineKey: string) => void;
  onRemoveRecurring: (key: string) => void;
  onCreateRecurring: (stopId: string, lineNumber: string, minutes: number, days: number[], walkMinutes: number) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
}

const MINUTES_OPTIONS = [2, 5, 10, 15];
const WALK_OPTIONS = [0, 5, 10, 15, 20]; // tempo a pé até o ponto; 0 = sem "hora de sair"
const STOP_RE = /^\d{1,6}$/;
const LINE_RE = /^[0-9A-Za-z]{1,6}$/;

/** Mesma higienização do onChange do campo de ponto: só dígitos, até 6. */
export function sanitizeStopId(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6);
}

function stopName(stopId: string): string | null {
  const id = stopId.padStart(5, '0');
  const fromJson = (PONTOS_DATA as Array<{ id: string; nome: string }>).find(p => p.id === id);
  if (fromJson) return fromJson.nome;
  const extra = findExtraStop(id);
  return extra ? extra.nome : null;
}

const AlertsPanel: React.FC<AlertsPanelProps> = ({
  theme, notifPermission, activeAlerts, recurringAlerts,
  initialStopId, onRemoveAlert, onRemoveRecurring, onCreateRecurring, onClose,
}) => {
  // O valor inicial passa pela mesma higienização/validação do onChange:
  // o nome do ponto aparece ao abrir o painel e a criação funciona sem digitar.
  const [stopId, setStopId] = useState(() => sanitizeStopId(initialStopId ?? ''));
  const [lineNumber, setLineNumber] = useState('');
  const [minutes, setMinutes] = useState(10);
  const [walkMinutes, setWalkMinutes] = useState(0);
  const [days, setDays] = useState<number[]>([...ALL_DAYS]);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const stopInputRef = useRef<HTMLInputElement>(null);

  const oneShotEntries = Object.entries(activeAlerts);
  const foundStopName = STOP_RE.test(stopId.trim()) ? stopName(stopId.trim()) : null;

  const toggleDay = (day: number) => {
    setDays(prev => {
      if (prev.includes(day)) {
        const next = prev.filter(d => d !== day);
        return next.length === 0 ? prev : next;
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  };

  const handleCreate = async () => {
    setFormError('');
    setFormSuccess('');
    // O valor exibido no campo é a fonte da verdade: o navegador pode ter
    // preenchido o campo (autofill) sem passar pelo onChange do React,
    // deixando o estado desatualizado — era o "ponto inválido" com o campo
    // mostrando 31700. Sem divergência, é idêntico ao estado.
    const domStop = sanitizeStopId(stopInputRef.current?.value ?? '');
    const stop = domStop || stopId.trim();
    const line = lineNumber.trim();
    if (!STOP_RE.test(stop)) { setFormError('Número do ponto inválido. Ex: 31700'); return; }
    if (!LINE_RE.test(line)) { setFormError('Número da linha inválido. Ex: 283'); return; }
    if (days.length === 0) { setFormError('Escolha ao menos um dia da semana.'); return; }
    setCreating(true);
    const result = await onCreateRecurring(stop, line, minutes, days, walkMinutes);
    setCreating(false);
    if (!result.ok) {
      setFormError(result.error === 'permission_denied'
        ? textoPermissaoNegada(ehAppNativo())
        : result.error === 'push_unavailable'
          ? textoPushIndisponivel(ehAppNativo())
          : 'Não foi possível criar o alerta. Tente de novo.');
      return;
    }
    setStopId('');
    setLineNumber('');
    setWalkMinutes(0);
    setFormSuccess(walkMinutes > 0
      ? `Alerta "hora de sair" criado! Ele avisa quando faltar ~${walkMinutes} min — o tempo da sua caminhada.`
      : 'Alerta todo dia criado! Ele dispara sozinho nos dias escolhidos.');
  };

  return (
    <div
      className="fixed inset-0 bg-black/80 z-[100] flex items-end justify-center p-4"
      onClick={onClose}
    >
      <div
        className={`${theme.card} border w-full max-w-sm rounded-[2rem] p-6 space-y-4 max-h-[85vh] overflow-y-auto`}
        onClick={e => e.stopPropagation()}
        style={{ animation: 'slideUp 0.25s ease-out' }}
      >
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-black uppercase tracking-widest text-yellow-400">
            <img src="/alert_on.png" alt="" style={{ width: 16, height: 16, objectFit: 'contain', display: 'inline', marginRight: 6 }} />
            Meus alertas
          </p>
          <button onClick={onClose} className="p-1 active:scale-95" aria-label="Fechar">
            <img src="/fechar.png" alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} />
          </button>
        </div>

        {/* ── Alertas de uma vez ─────────────────────────────────────────── */}
        <div className="space-y-2">
          <p className={`text-[9px] font-bold ${theme.subtext} uppercase tracking-widest`}>
            Só uma vez
          </p>
          {oneShotEntries.length === 0 ? (
            <p className={`text-xs ${theme.subtext}`}>Nenhum alerta de uma vez ativo.</p>
          ) : oneShotEntries.map(([lineKey, mins]) => {
            const [sId, line] = lineKey.split('::');
            return (
              <div key={lineKey} className={`${theme.card} border rounded-2xl px-3 py-2.5 flex items-center gap-2`}>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-black truncate">Linha {line} • Ponto {sId}</p>
                  <p className={`text-[10px] font-bold uppercase tracking-widest ${theme.subtext}`}>
                    Avisa quando faltar {mins} min
                  </p>
                </div>
                <button
                  onClick={() => onRemoveAlert(lineKey)}
                  className="p-1.5 active:scale-90 shrink-0"
                  aria-label={`Cancelar alerta da linha ${line}`}
                >
                  <img src="/fechar.png" alt="" style={{ width: 16, height: 16, objectFit: 'contain' }} />
                </button>
              </div>
            );
          })}
        </div>

        {/* ── Alertas todo dia ───────────────────────────────────────────── */}
        <div className="space-y-2">
          <p className={`text-[9px] font-bold ${theme.subtext} uppercase tracking-widest`}>
            Todo dia
          </p>
          {recurringAlerts.length === 0 ? (
            <p className={`text-xs ${theme.subtext}`}>Nenhum alerta todo dia. Crie um abaixo.</p>
          ) : recurringAlerts.map(a => (
            <div key={a.key} className={`${theme.card} border rounded-2xl px-3 py-2.5 flex items-center gap-2`}>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-black truncate">Linha {a.lineNumber} • Ponto {a.stopId}</p>
                <p className={`text-[10px] font-bold uppercase tracking-widest ${theme.subtext}`}>
                  {a.walkMinutes && a.walkMinutes > 0
                    ? `Hora de sair · ~${a.walkMinutes} min a pé`
                    : `Avisa quando faltar ${a.thresholdMinutes} min`}
                </p>
                <div className="flex gap-1 mt-1.5">
                  {WEEKDAYS.map((label, i) => (
                    <span
                      key={label}
                      className={`flex h-5 w-5 items-center justify-center rounded-full text-[8px] font-black ${
                        a.days.includes(i) ? 'bg-yellow-400 text-black' : `${theme.subtext} opacity-40`
                      }`}
                    >
                      {label[0]}
                    </span>
                  ))}
                </div>
              </div>
              <button
                onClick={() => onRemoveRecurring(a.key)}
                className="p-1.5 active:scale-90 shrink-0"
                aria-label={`Cancelar alerta todo dia da linha ${a.lineNumber}`}
              >
                <img src="/fechar.png" alt="" style={{ width: 16, height: 16, objectFit: 'contain' }} />
              </button>
            </div>
          ))}
        </div>

        {/* ── Novo alerta todo dia ───────────────────────────────────────── */}
        <div className="space-y-3 border-t border-white/10 pt-4">
          <p className={`text-[9px] font-bold ${theme.subtext} uppercase tracking-widest`}>
            Novo alerta todo dia
          </p>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext}`}>Ponto</span>
              <input
                ref={stopInputRef}
                value={stopId}
                onChange={e => setStopId(sanitizeStopId(e.target.value))}
                onBlur={e => { const v = sanitizeStopId(e.target.value); if (v !== stopId) setStopId(v); }}
                inputMode="numeric"
                placeholder="31700"
                className={`${theme.card} border rounded-xl w-full px-3 py-2.5 text-sm font-black outline-none focus:border-yellow-400`}
              />
            </label>
            <label className="block">
              <span className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext}`}>Linha</span>
              <input
                value={lineNumber}
                onChange={e => setLineNumber(e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 6))}
                placeholder="283"
                className={`${theme.card} border rounded-xl w-full px-3 py-2.5 text-sm font-black outline-none focus:border-yellow-400 uppercase`}
              />
            </label>
          </div>
          {foundStopName && (
            <p className={`text-xs ${theme.subtext} -mt-1`}>{foundStopName}</p>
          )}

          <div className={walkMinutes > 0 ? 'opacity-40' : undefined}>
            <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} mb-2`}>
              Avisar quando faltar
            </p>
            <div className="grid grid-cols-4 gap-2">
              {MINUTES_OPTIONS.map(min => (
                <button
                  key={min}
                  onClick={() => setMinutes(min)}
                  disabled={walkMinutes > 0}
                  className={`${theme.card} border rounded-xl py-2 font-black text-center active:scale-95 transition-transform ${
                    minutes === min ? 'border-yellow-400' : ''
                  }`}
                >
                  <span className="block text-lg font-black text-yellow-400">{min}</span>
                  <span className={`text-[8px] font-black uppercase tracking-widest ${theme.subtext}`}>min</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} mb-2`}>
              Tempo a pé até o ponto
            </p>
            <div className="grid grid-cols-5 gap-2">
              {WALK_OPTIONS.map(w => (
                <button
                  key={w}
                  onClick={() => setWalkMinutes(w)}
                  className={`${theme.card} border rounded-xl py-2 font-black text-center active:scale-95 transition-transform ${
                    walkMinutes === w ? 'border-yellow-400' : ''
                  }`}
                >
                  <span className="block text-lg font-black text-yellow-400">{w === 0 ? '—' : w}</span>
                  <span className={`text-[8px] font-black uppercase tracking-widest ${theme.subtext}`}>{w === 0 ? 'sem' : 'min a pé'}</span>
                </button>
              ))}
            </div>
            {walkMinutes > 0 && (
              <p className={`text-[10px] font-bold ${theme.subtext} mt-2 leading-relaxed`}>
                Alerta "hora de sair": avisa quando o ônibus estiver a ~{walkMinutes} min
                do ponto — o tempo da sua caminhada. O "avisar quando faltar" acima
                fica desligado nesse modo.
              </p>
            )}
          </div>

          <div>
            <p className={`text-[9px] font-black uppercase tracking-widest ${theme.subtext} mb-2`}>
              Dias da semana
            </p>
            <div className="grid grid-cols-7 gap-1.5">
              {WEEKDAYS.map((label, i) => (
                <button
                  key={label}
                  onClick={() => toggleDay(i)}
                  className={`rounded-xl py-2 text-[10px] font-black active:scale-95 transition-transform ${
                    days.includes(i)
                      ? 'bg-yellow-400 text-black'
                      : `${theme.card} border ${theme.subtext}`
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={handleCreate}
            disabled={creating}
            className="w-full rounded-2xl bg-yellow-400 py-3.5 font-black text-black active:scale-[0.98] transition-transform disabled:opacity-50"
          >
            {creating ? 'Criando...' : 'Criar alerta todo dia'}
          </button>

          {formError && (
            <p className="text-[10px] text-red-400 font-bold uppercase tracking-widest text-center">{formError}</p>
          )}
          {formSuccess && (
            <p className="text-[10px] text-emerald-400 font-bold uppercase tracking-widest text-center">{formSuccess}</p>
          )}
          {notifPermission === 'denied' && (
            <p className="text-[9px] text-red-400 font-bold uppercase tracking-widest text-center">
              {textoNotificacoesBloqueadas(ehAppNativo())}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default AlertsPanel;
