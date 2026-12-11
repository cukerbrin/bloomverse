export const visitorKinds = ['butterfly', 'ladybug', 'dragonfly', 'firefly'] as const;
export type VisitorKind = (typeof visitorKinds)[number];
export type VisitorPhase = 'arriving' | 'landed' | 'departing';
export type Visitor = { kind: VisitorKind; phase: VisitorPhase; id: number; still: boolean };

const flightTime = 4_000;
const stayTime = 3_000;

type VisitorSchedule = {
  visitor: Visitor | null;
  deadline: number;
  sequence: number;
  seen: VisitorKind[];
  last: VisitorKind | null;
};

type Step = { now: number; entropy: number; canLand: boolean; reducedMotion: boolean };
type VisitorAction = ({ type: 'invite'; kind?: VisitorKind } | { type: 'advance' }) & Step;

function sample(range: number, entropy: number) {
  return Math.floor(Math.max(0, Math.min(1 - Number.EPSILON, entropy)) * range);
}

export function createVisitorSchedule(entropy: number): VisitorSchedule {
  return { visitor: null, deadline: 12_000 + sample(8_001, entropy), sequence: 0, seen: [], last: null };
}

function startVisit(state: VisitorSchedule, action: VisitorAction): VisitorSchedule {
  const seen = state.seen.length === visitorKinds.length ? [] : state.seen;
  const choices = visitorKinds.filter((kind) => !seen.includes(kind) && kind !== state.last);
  const kind = (action.type === 'invite' && action.kind) || choices[sample(choices.length, action.entropy)];
  const still = action.reducedMotion;
  const phase = still && action.canLand && kind !== 'firefly' ? 'landed' : 'arriving';
  const id = state.sequence + 1;
  return {
    visitor: { kind, phase, id, still },
    deadline: action.now + (still ? stayTime : flightTime),
    sequence: id,
    seen: seen.includes(kind) ? seen : [...seen, kind],
    last: kind,
  };
}

export function nextVisitorDeadline(state: VisitorSchedule, reducedMotion: boolean) {
  return reducedMotion && !state.visitor ? null : state.deadline;
}

export function visitorReducer(state: VisitorSchedule, action: VisitorAction): VisitorSchedule {
  const { visitor } = state;
  if (action.type === 'invite') return visitor ? state : startVisit(state, action);
  if (action.now < state.deadline) return state;
  if (!visitor) return action.reducedMotion ? state : startVisit(state, action);
  if (visitor.still || action.reducedMotion || visitor.phase === 'departing') {
    return { ...state, visitor: null, deadline: action.now + 30_000 + sample(30_001, action.entropy) };
  }
  const phase = visitor.phase === 'arriving' && visitor.kind !== 'firefly' && action.canLand ? 'landed' : 'departing';
  return { ...state, visitor: { ...visitor, phase }, deadline: action.now + (phase === 'landed' ? stayTime : flightTime) };
}
