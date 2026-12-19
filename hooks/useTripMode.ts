import { useState, useEffect, useRef, useCallback } from 'react';
import { BusLine } from '../types';
import { haptic } from '../utils';
import {
  deveRecalcularRota, parseRespostaRota, rotaRetaFallback, urlRotaAPe,
  type Posicao, type RotaAPe,
} from '../utils/rotaAPe';

export interface TripTarget {
  stopId: string;
  stopNome: string;
  stopLat: number;
  stopLng: number;
  lineNumber: string;
  destination: string;
  minutesWhenSet: number;
  setAt: number;
}

export interface UserLocation {
  lat: number;
  lng: number;
  accuracy: number;
}

/** Trajeto a pé até o ponto (ver utils/rotaAPe.ts). */
export type RouteInfo = RotaAPe;

export interface UseTripModeReturn {
  tripTarget: TripTarget | null;
  secondsRemaining: number | null;
  isActive: boolean;
  isArriving: boolean;
  userLocation: UserLocation | null;
  routeInfo: RouteInfo | null;
  locationStatus: 'idle' | 'loading' | 'granted' | 'denied';
  urgencyStatus: 'ok' | 'hurry' | 'arrived_at_stop';
  startTrip: (line: BusLine, stopId: string, stopNome: string, stopLat: number, stopLng: number) => void;
  cancelTrip: () => void;
  updateFromLines: (lines: BusLine[]) => void;
}

const parseMinutes = (t?: string): number | null => {
  if (!t || t === 'SEM PREVISÃO') return null;
  if (t.toLowerCase().includes('agora')) return 0;
  const n = parseInt(t.replace(/\D/g, ''));
  return isNaN(n) ? null : n;
};

const calcDistM = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

async function fetchRoute(de: Posicao, ate: Posicao): Promise<RouteInfo> {
  try {
    const res = await fetch(urlRotaAPe(de, ate));
    if (res.ok) {
      const rota = parseRespostaRota(await res.json());
      if (rota) return rota;
    }
  } catch {
    // Sem rede ou serviço fora do ar: cai para a linha reta abaixo.
  }
  // Fallback honesto: linha reta marcada como aproximada (guia, não trajeto).
  // Antes, resposta de erro da API devolvia null e nenhuma linha era desenhada.
  return rotaRetaFallback(de, ate);
}

export function useTripMode(onSendNotification?: (title: string, body: string) => void): UseTripModeReturn {
  const [tripTarget, setTripTarget] = useState<TripTarget | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number | null>(null);
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [locationStatus, setLocationStatus] = useState<'idle' | 'loading' | 'granted' | 'denied'>('idle');

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const notifiedRef = useRef<Set<string>>(new Set());
  const ultimaBuscaRotaRef = useRef<Posicao | null>(null);
  const tripTargetRef = useRef<TripTarget | null>(null);
  const secondsRemainingRef = useRef<number | null>(null);

  useEffect(() => { tripTargetRef.current = tripTarget; }, [tripTarget]);
  useEffect(() => { secondsRemainingRef.current = secondsRemaining; }, [secondsRemaining]);

  const clearTimer = useCallback(() => {
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
  }, []);

  const clearWatcher = useCallback(() => {
    if (watchIdRef.current !== null) { navigator.geolocation.clearWatch(watchIdRef.current); watchIdRef.current = null; }
    ultimaBuscaRotaRef.current = null;
  }, []);

  const startCountdown = useCallback((minutes: number) => {
    clearTimer();
    let secs = minutes * 60;
    setSecondsRemaining(secs);
    intervalRef.current = setInterval(() => {
      secs -= 1;
      if (secs <= 0) { setSecondsRemaining(0); clearTimer(); }
      else setSecondsRemaining(secs);
    }, 1000);
  }, [clearTimer]);

  const startGPS = useCallback((target: TripTarget) => {
    if (!navigator.geolocation) { setLocationStatus('denied'); return; }
    setLocationStatus('loading');
    ultimaBuscaRotaRef.current = null;

    const destino: Posicao = { lat: target.stopLat, lng: target.stopLng };

    // Busca o trajeto a pé uma vez e só recalcula quando o usuário anda
    // uma distância relevante (>50 m) — respeita a política do serviço de
    // roteamento e não redesenha a linha a cada leitura do GPS.
    const buscarRotaSePreciso = (pos: Posicao) => {
      if (!deveRecalcularRota(ultimaBuscaRotaRef.current, pos)) return;
      ultimaBuscaRotaRef.current = pos;
      fetchRoute(pos, destino).then((rota) => {
        // Ignora resposta velha se a viagem trocou/cancelou no meio.
        if (tripTargetRef.current?.stopId === target.stopId) setRouteInfo(rota);
      });
    };

    watchIdRef.current = navigator.geolocation.watchPosition(
      pos => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        setLocationStatus('granted');
        setUserLocation(loc);
        buscarRotaSePreciso(loc);
      },
      (err) => {
        // Só PERMISSION_DENIED é "GPS negado". Timeout/indisponível é
        // passageiro: o watch continua e a próxima leitura pode vir.
        if (err.code !== err.PERMISSION_DENIED) return;
        setLocationStatus('denied');
        // Posição e rota velhas não podem continuar na tela como se
        // fossem atuais (card "A pé", marcador, "você está no ponto").
        setUserLocation(null);
        setRouteInfo(null);
        ultimaBuscaRotaRef.current = null;
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
  }, []);

  const startTrip = useCallback((
    line: BusLine,
    stopId: string,
    stopNome: string,
    stopLat: number,
    stopLng: number,
  ) => {
    const mins = parseMinutes(line.nextArrival);
    if (mins === null) return;

    haptic([40, 30, 80]);
    notifiedRef.current.clear();

    const target: TripTarget = {
      stopId, stopNome, stopLat, stopLng,
      lineNumber: line.number,
      destination: line.destination,
      minutesWhenSet: mins,
      setAt: Date.now(),
    };

    setTripTarget(target);
    setRouteInfo(null);
    setUserLocation(null);
    startCountdown(mins);
    startGPS(target);
  }, [startCountdown, startGPS]);

  const cancelTrip = useCallback(() => {
    clearTimer();
    clearWatcher();
    setTripTarget(null);
    setSecondsRemaining(null);
    setUserLocation(null);
    setRouteInfo(null);
    setLocationStatus('idle');
    notifiedRef.current.clear();
    haptic(30);
  }, [clearTimer, clearWatcher]);

  const updateFromLines = useCallback((lines: BusLine[]) => {
    const target = tripTargetRef.current;
    const secs = secondsRemainingRef.current;
    if (!target) return;

    const matching = lines.find(
      l => l.number === target.lineNumber && (l.stopSource ?? '') === target.stopId
    );
    if (!matching) return;

    const newMins = parseMinutes(matching.nextArrival);
    if (newMins === null) return;

    const elapsedSecs = Math.floor((Date.now() - target.setAt) / 1000);
    const expectedRemaining = Math.max(0, target.minutesWhenSet * 60 - elapsedSecs);
    const drift = Math.abs(newMins * 60 - expectedRemaining);

    if (drift > 90) {
      setTripTarget(prev => prev ? { ...prev, minutesWhenSet: newMins, setAt: Date.now() } : null);
      startCountdown(newMins);
    }

    const thresholds = [5 * 60, 2 * 60, 60];
    for (const t of thresholds) {
      const key = `${target.lineNumber}-${t}`;
      if (!notifiedRef.current.has(key) && (secs ?? 0) <= t && (secs ?? 0) > t - 30) {
        notifiedRef.current.add(key);
        const label = t >= 60 ? `${Math.round(t / 60)} min` : `${t}s`;
        onSendNotification?.('Baú chegando!', `Linha ${target.lineNumber} chega em ~${label} no ponto ${target.stopId}!`);
        haptic([100, 50, 100]);
      }
    }
  }, [startCountdown, onSendNotification]);

  useEffect(() => {
    return () => { clearTimer(); clearWatcher(); };
  }, [clearTimer, clearWatcher]);

  const isActive = tripTarget !== null && secondsRemaining !== null;
  const isArriving = isActive && (secondsRemaining ?? Infinity) <= 90;

  // Calcula urgência baseado em tempo a pé vs tempo do ônibus
  const distM = userLocation && tripTarget
    ? calcDistM(userLocation.lat, userLocation.lng, tripTarget.stopLat, tripTarget.stopLng)
    : null;
  const atStop = distM !== null && distM <= 50;
  const walkMins = routeInfo?.walkingMinutes ?? (distM ? Math.max(1, Math.round(distM / 80)) : null);
  const busMins = secondsRemaining !== null ? Math.ceil(secondsRemaining / 60) : null;
  const urgencyStatus = atStop
    ? 'arrived_at_stop'
    : walkMins !== null && busMins !== null && walkMins > busMins
      ? 'hurry'
      : 'ok';

  return {
    tripTarget,
    secondsRemaining,
    isActive,
    isArriving,
    userLocation,
    routeInfo,
    locationStatus,
    urgencyStatus,
    startTrip,
    cancelTrip,
    updateFromLines,
  };
}
