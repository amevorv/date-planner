import { useEffect, useState } from 'react';
import type { Price } from './places';

export interface Plan {
  id: string;
  ideaName: string;
  placeName: string;
  address: string | null;
  mapsUrl: string;
  date: string;
  time: string;
  /** Who sent it, when it came in through a code. */
  from?: string | null;
  /** True once it's in the owner's private file. */
  synced?: boolean;
  /** True once a guest has sent it with a code. */
  sent?: boolean;
}

export const when = (plan: Plan) =>
  new Date(`${plan.date}T${plan.time}`).toLocaleString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  });

/** What happened to a date after saving it. */
export type SaveResult = 'sent' | 'saved' | 'waiting' | 'device';

export const PRICE_LABEL: Record<Price, string> = { 0: 'Free', 1: '₵', 2: '₵₵', 3: '₵₵₵' };
export const PRICE_NAME: Record<Price, string> = { 0: 'Free', 1: 'Low cost', 2: 'Mid-range', 3: 'Splurge' };
export const PRICES: Price[] = [0, 1, 2, 3];

export const RADII = [5, 10, 25, 50, 100, 250];

export const formatDistance = (km: number) => `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;

export function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage can be blocked in private browsing; the app still works for this visit.
    }
  }, [key, value]);
  return [value, setValue] as const;
}

export function useHash(): string {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return hash.replace(/^#\/?/, '');
}
