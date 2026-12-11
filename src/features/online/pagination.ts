import { useCallback, useState } from 'react';
import { pageSize } from './api';
import { useOnlineAction, useOnlineQuery } from './hooks';

export function useOnlinePages<T extends { id: string }>(key: string, load: (before?: T) => Promise<T[]>) {
  const firstPage = useCallback(() => load(), [load]);
  const state = useOnlineQuery(key, firstPage);
  const [extra, setExtra] = useState<{ base: T[]; pages: T[]; exhausted: boolean }>();
  const moreAction = useOnlineAction();
  const previous = extra?.base === state.data ? extra : undefined;
  const data = state.data && [...state.data, ...previous?.pages ?? []];
  const hasMore = !previous?.exhausted && (state.data?.length ?? 0) === pageSize;

  async function more() {
    if (!state.data || !hasMore || state.pending || !data?.length) return;
    const base = state.data;
    await moreAction.run(async () => {
      const page = await load(data[data.length - 1]);
      const visible = new Set(data.map(({ id }) => id));
      setExtra({ base, pages: [...previous?.pages ?? [], ...page.filter(({ id }) => !visible.has(id))], exhausted: page.length < pageSize });
    });
  }

  function refresh() {
    moreAction.setError(null);
    state.refresh();
  }

  return { ...state, data, hasMore, more, moreBusy: moreAction.busy, moreError: moreAction.error, refresh };
}
