import { useCallback, useEffect, useRef, useState } from 'react';
import { SERVICE_URL } from './config';
import { useStored, type Plan } from './lib';
import * as service from './service';

/** Saved dates: on this device only, sent with a guest code, or kept in the owner's private file. */
export function useDates() {
  const [plans, setPlans] = useStored<Plan[]>('date-planner:plans', []);
  const [session, setSession] = useStored<string | null>('date-planner:session', null);
  const [guestCode, setGuestCode] = useStored<string | null>('date-planner:guest-code', null);
  const [codes, setCodes] = useState<service.Code[]>([]);
  const [problem, setProblem] = useState('');
  const latest = useRef(plans);
  latest.current = plans;

  const apply = useCallback((state: service.OwnerState) => {
    setCodes(state.codes);
    const known = new Set(state.dates.map((date) => date.id));
    // Keep anything saved here that hasn't reached the file yet.
    setPlans((old) => [
      ...state.dates.map((date) => ({ ...date, synced: true })),
      ...old.filter((plan) => !plan.synced && !known.has(plan.id)),
    ]);
    setProblem('');
  }, [setPlans]);

  const endSession = useCallback(() => {
    setSession(null);
    setCodes([]);
    // The private file still has these, so don't leave a copy on a signed-out device.
    setPlans((old) => old.filter((plan) => !plan.synced));
  }, [setPlans, setSession]);

  const failed = useCallback((error: unknown) => {
    if (error instanceof service.ServiceError && error.status === 401) endSession();
    setProblem(service.messageOf(error));
  }, [endSession]);

  const refresh = useCallback(async () => {
    if (!session || !SERVICE_URL) return;
    try {
      const waiting = latest.current.filter((plan) => !plan.synced).slice(0, 100);
      apply(waiting.length > 0 ? await service.saveDates(session, waiting) : await service.getState(session));
    } catch (error) {
      failed(error);
    }
  }, [session, apply, failed]);

  useEffect(() => {
    void refresh();
    const onReturn = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('online', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('online', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [refresh]);

  /** Resolves with what to tell the person; rejects when a guest's date wasn't sent. */
  const addPlan = async (plan: Plan): Promise<string> => {
    if (guestCode && !session) {
      try {
        await service.sendDate(guestCode, plan);
      } catch (error) {
        if (error instanceof service.ServiceError && error.status === 401) setGuestCode(null);
        throw error;
      }
      setPlans((old) => [...old, plan]);
      return 'Sent';
    }
    setPlans((old) => [...old, plan]);
    if (!session) return 'Saved';
    try {
      apply(await service.saveDates(session, [plan]));
      return 'Saved';
    } catch (error) {
      failed(error);
      return 'Saved on this device for now';
    }
  };

  const removePlan = async (plan: Plan) => {
    if (!plan.synced || !session) {
      setPlans((old) => old.filter((item) => item.id !== plan.id));
      return;
    }
    try {
      apply(await service.removeItem(session, 'dates', plan.id));
    } catch (error) {
      failed(error);
    }
  };

  const signIn = async (password: string) => {
    const next = await service.login(password);
    setGuestCode(null);
    setProblem('');
    setSession(next);
  };

  const signOut = () => {
    // Signing out here always works; telling the service is best effort.
    if (session) service.logout(session).catch(() => undefined);
    endSession();
    setProblem('');
  };

  const createCode = async (label: string): Promise<string | null> => {
    if (!session) return null;
    try {
      const made = await service.createCode(session, label);
      apply(made.state);
      return made.code;
    } catch (error) {
      failed(error);
      return null;
    }
  };

  const cancelCode = async (id: string) => {
    if (!session) return;
    try {
      apply(await service.removeItem(session, 'codes', id));
    } catch (error) {
      failed(error);
    }
  };

  return {
    plans, codes, problem, signedIn: Boolean(session), isGuest: Boolean(guestCode) && !session,
    addPlan, removePlan, signIn, signOut, createCode, cancelCode, setGuestCode,
  };
}
