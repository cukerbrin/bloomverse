export const DECOR_ITEMS = ['sun', 'leaf', 'cloud', 'snail', 'star', 'label'] as const;
export const CARE_OUTCOMES = ['noWater', 'watered', 'checkLater'] as const;
export const PERSONALITIES = ['philosopher', 'grumpy', 'artist'] as const;

export type DecorItem = (typeof DECOR_ITEMS)[number];
export type CareOutcome = (typeof CARE_OUTCOMES)[number];
export type CompletedCare = Exclude<CareOutcome, 'checkLater'>;
export type Personality = (typeof PERSONALITIES)[number];
export type Parcel = 'welcome' | 'weekly';

export const CARE_XP = 20;
export const LEVEL_XP = 100;

type JournalEntry =
  | { kind: 'welcome' }
  | { kind: 'care'; outcome: CompletedCare }
  | { kind: 'photo' };

export interface DemoState {
  xp: number;
  careOutcome: CompletedCare | null;
  photoRecorded: boolean;
  inventory: readonly DecorItem[];
  equippedDecor: DecorItem | null;
  personality: Personality;
  claimedParcels: readonly Parcel[];
  journal: readonly JournalEntry[];
}

export type DemoAction =
  | { type: 'completeCare'; outcome: CareOutcome }
  | { type: 'recordPhoto' }
  | { type: 'claimParcel'; parcel: Parcel; item: DecorItem }
  | { type: 'equipDecor'; item: DecorItem | null }
  | { type: 'setPersonality'; personality: Personality }
  | { type: 'reset' };

export const INITIAL_DEMO_STATE: DemoState = {
  xp: 20,
  careOutcome: null,
  photoRecorded: false,
  inventory: [],
  equippedDecor: null,
  personality: 'philosopher',
  claimedParcels: [],
  journal: [{ kind: 'welcome' }],
};

export function availableDecor(state: DemoState): DecorItem[] {
  return DECOR_ITEMS.filter((item) => !state.inventory.includes(item));
}

function availableParcels(state: DemoState): Parcel[] {
  const earned: Parcel[] = state.photoRecorded ? ['welcome', 'weekly'] : ['welcome'];
  return earned.filter((parcel) => !state.claimedParcels.includes(parcel));
}

export function nextParcel(state: DemoState): Parcel | undefined {
  return availableParcels(state)[0];
}

export function remainingParcelCount(state: DemoState): number {
  return availableParcels(state).length;
}

export function demoReducer(state: DemoState, action: DemoAction): DemoState {
  switch (action.type) {
    case 'completeCare':
      if (state.careOutcome || action.outcome === 'checkLater') return state;
      return {
        ...state,
        xp: state.xp + CARE_XP,
        careOutcome: action.outcome,
        journal: [...state.journal, { kind: 'care', outcome: action.outcome }],
      };
    case 'recordPhoto':
      if (state.photoRecorded) return state;
      return { ...state, photoRecorded: true, journal: [...state.journal, { kind: 'photo' }] };
    case 'claimParcel':
      if (!availableParcels(state).includes(action.parcel) || !availableDecor(state).includes(action.item)) {
        return state;
      }
      return {
        ...state,
        inventory: [...state.inventory, action.item],
        claimedParcels: [...state.claimedParcels, action.parcel],
      };
    case 'equipDecor':
      if (action.item && !state.inventory.includes(action.item)) return state;
      return { ...state, equippedDecor: action.item };
    case 'setPersonality':
      return { ...state, personality: action.personality };
    case 'reset':
      return INITIAL_DEMO_STATE;
  }
}
