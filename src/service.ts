import { SERVICE_URL } from './config';
import type { Plan } from './lib';

export interface Code {
  id: string;
  label: string;
  createdAt: string;
}

export interface OwnerState {
  codes: Code[];
  dates: Plan[];
}

/** status is 0 when the service couldn't be reached at all. */
export class ServiceError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export const messageOf = (error: unknown) =>
  error instanceof ServiceError ? error.message : 'Something went wrong. Try again.';

async function call<T>(method: string, path: string, body?: unknown, session?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SERVICE_URL}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(session ? { Authorization: `Bearer ${session}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ServiceError(0, 'Couldn’t connect. Check your internet, then try again.');
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new ServiceError(res.status, data?.error ?? 'Something went wrong. Try again.');
  return data;
}

export const checkCode = (code: string) => call<{ ok: true }>('POST', '/guest/check', { code });
export const sendDate = (code: string, date: Plan) => call<{ ok: true }>('POST', '/guest/pick', { code, date });

export const login = async (password: string) =>
  (await call<{ session: string }>('POST', '/owner/login', { password })).session;
export const logout = (session: string) => call<{ ok: true }>('POST', '/owner/logout', {}, session);
export const getState = (session: string) => call<OwnerState>('GET', '/owner/state', undefined, session);
export const createCode = (session: string, label: string) =>
  call<{ code: string; state: OwnerState }>('POST', '/owner/codes', { label }, session);
export const saveDates = (session: string, dates: Plan[]) => call<OwnerState>('POST', '/owner/dates', { dates }, session);
export const removeItem = (session: string, list: 'codes' | 'dates', id: string) =>
  call<OwnerState>('DELETE', `/owner/${list}/${encodeURIComponent(id)}`, undefined, session);
