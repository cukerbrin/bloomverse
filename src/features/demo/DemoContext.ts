import { createContext, useContext, type Dispatch } from 'react';
import type { DemoAction, DemoState } from './demoState';

export const DemoContext = createContext<{ state: DemoState; dispatch: Dispatch<DemoAction> } | null>(null);

export function useDemo() {
  const context = useContext(DemoContext);
  if (!context) throw new Error('Demo state is available inside the demo provider.');
  return context;
}
