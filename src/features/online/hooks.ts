import { useEffect, useReducer, useRef, useState } from 'react';
import { errorDetail } from './api';

export function useOnlineQuery<T>(key: string, load: () => Promise<T>) {
  const [version, refresh] = useReducer((value: number) => value + 1, 0);
  const [result, setResult] = useState<{ key: string; version: number; data?: T; error?: unknown }>();

  useEffect(() => {
    let current = true;
    void load().then(
      (data) => {
        if (current) setResult({ key, version, data });
      },
      (error: unknown) => {
        if (current) setResult((previous) => ({ key, version, data: previous?.key === key ? previous.data : undefined, error }));
      },
    );
    return () => { current = false; };
  }, [key, load, version]);

  const current = result?.key === key ? result : undefined;
  return { data: current?.data, error: current?.error, pending: !current || current.version !== version, refresh };
}

export function useOnlineAction() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (failure) {
      setError(errorDetail(failure));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return { run, busy, error, setError };
}
