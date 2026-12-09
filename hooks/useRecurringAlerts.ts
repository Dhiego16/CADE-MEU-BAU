import { useState, useCallback, useRef } from 'react';
import { haptic } from '../utils';
import { registerRecurringAlert, unregisterRecurringAlert } from './usePushNotifications';

export interface RecurringAlert {
  key: string; // chave devolvida pelo Worker (ralert:...), usada para cancelar
  stopId: string;
  lineNumber: string;
  thresholdMinutes: number;
  days: number[]; // 0=domingo .. 6=sábado
  /** Tempo a pé até o ponto, em minutos. > 0 = alerta "hora de sair". */
  walkMinutes?: number;
  createdAt: number;
}

export const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

const STORAGE_KEY = 'cade_meu_bau_recurring_alerts';

function loadStored(): RecurringAlert[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(a => a && typeof a.key === 'string' && typeof a.stopId === 'string');
  } catch { return []; }
}

// Alertas recorrentes ("todo dia"): a definição fica salva no aparelho e
// a chave do Worker é guardada junto, para listar e cancelar. O Worker
// não tem índice por usuário — sem a chave guardada aqui, o alerta não
// poderia ser cancelado pelo app.
export function useRecurringAlerts() {
  const [recurringAlerts, setRecurringAlerts] = useState<RecurringAlert[]>(loadStored);
  const recurringAlertsRef = useRef(recurringAlerts);

  const persist = useCallback((next: RecurringAlert[]) => {
    recurringAlertsRef.current = next;
    setRecurringAlerts(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }, []);

  const createRecurringAlert = useCallback(async (
    stopId: string,
    lineNumber: string,
    minutes: number,
    days: number[],
    walkMinutes: number = 0
  ): Promise<{ ok: boolean; error?: string }> => {
    const result = await registerRecurringAlert(stopId, lineNumber, minutes, days, walkMinutes);
    if (!result.ok || !result.key) return { ok: false, error: result.error };
    haptic([40, 30, 60]);
    persist([...recurringAlertsRef.current, {
      key: result.key,
      stopId,
      lineNumber: lineNumber.toUpperCase(),
      thresholdMinutes: minutes,
      days: [...days].sort((a, b) => a - b),
      ...(walkMinutes > 0 ? { walkMinutes } : {}),
      createdAt: Date.now(),
    }]);
    return { ok: true };
  }, [persist]);

  const removeRecurringAlert = useCallback((key: string) => {
    haptic(40);
    persist(recurringAlertsRef.current.filter(a => a.key !== key));
    unregisterRecurringAlert(key);
  }, [persist]);

  return { recurringAlerts, recurringAlertsRef, createRecurringAlert, removeRecurringAlert };
}
