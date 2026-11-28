import { useSyncExternalStore } from 'react';
import { createGreenhouseStore, GREENHOUSE_STORAGE_KEY } from './greenhouseStorage';

const store = createGreenhouseStore(() => window.localStorage);

window.addEventListener('storage', (event) => {
  if (event.key === GREENHOUSE_STORAGE_KEY || event.key === null) store.refresh();
});

export const updateGreenhouseStorage = store.update;

export function useGreenhouseStorage() {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
