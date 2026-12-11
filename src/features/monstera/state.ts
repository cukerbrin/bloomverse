import { chooseLine, type DialogueLine } from './dialogue';
import type { Emotion, Gaze, Interaction } from './types';

type ReactionRequest = {
  event: Interaction;
  entropy: number;
  speak: boolean;
  leafId?: string;
};

type ReactionPhase = {
  kind: 'reaction';
  emotion: Emotion;
  priority: number;
  leafId: string | null;
  until: number;
  stage: 'pose' | 'speech' | 'settle';
  line: DialogueLine | null;
};

type Phase = { kind: 'idle' } | { kind: 'sleeping' } | {
  kind: 'waking';
  until: number;
  pending: ReactionRequest | null;
} | ReactionPhase;

export type MonsteraState = {
  phase: Phase;
  gaze: Gaze;
  blinkUntil: number | null;
  nextBlinkAt: number;
  nextGazeAt: number;
  nextSpeechAt: number;
  recentLines: readonly string[];
  lastInteraction: Partial<Record<Interaction, number>>;
  reactionSequence: number;
  accessory: boolean;
};

export type MonsteraAction =
  | ({ type: 'react'; now: number; replace?: boolean } & ReactionRequest)
  | { type: 'advance'; now: number; entropy: number; idleMotion: boolean }
  | { type: 'gaze'; gaze: Gaze; now: number }
  | { type: 'preview'; emotion: Emotion; now: number; entropy: number; speak: boolean }
  | { type: 'sleep'; now: number }
  | { type: 'discard'; now: number; entropy: number }
  | { type: 'silence'; now: number };

const patterns: Record<Interaction, { emotion: Emotion; priority: number; cooldown: number; poseTime: number }> = {
  greeting: { emotion: 'greeting', priority: 10, cooldown: 25_000, poseTime: 800 },
  return: { emotion: 'greeting', priority: 15, cooldown: 20_000, poseTime: 800 },
  touch: { emotion: 'touch', priority: 30, cooldown: 550, poseTime: 410 },
  photo: { emotion: 'surprised', priority: 40, cooldown: 1_350, poseTime: 700 },
  accessory: { emotion: 'thinking', priority: 40, cooldown: 650, poseTime: 780 },
  care: { emotion: 'joy', priority: 50, cooldown: 1_550, poseTime: 780 },
  'new-leaf': { emotion: 'new-leaf', priority: 60, cooldown: 2_100, poseTime: 1_250 },
};

const gazeChoices: readonly Gaze[] = [
  { x: -.52, y: -.28 }, { x: .55, y: -.18 }, { x: -.29, y: .23 },
  { x: .32, y: .29 }, { x: 0, y: -.4 }, { x: .14, y: .09 },
];

const previewTime: Record<Emotion, number> = {
  idle: 0, greeting: 2_100, talking: 2_300, laughing: 2_180, joy: 2_200,
  sad: 2_450, annoyed: 2_250, surprised: 1_900, sleeping: 0, waking: 820,
  dancing: 3_300, touch: 1_450, thinking: 2_450, 'new-leaf': 3_050,
};

const centered: Gaze = { x: 0, y: 0 };
const wakeTime = 820;

export const initialMonsteraState: MonsteraState = {
  phase: { kind: 'idle' },
  gaze: centered,
  blinkUntil: null,
  nextBlinkAt: 2_700,
  nextGazeAt: 4_600,
  nextSpeechAt: 0,
  recentLines: [],
  lastInteraction: {},
  reactionSequence: 0,
  accessory: false,
};

function blinkInterval(entropy: number) {
  return 2_300 + Math.round(3_500 * entropy);
}

function gazeInterval(entropy: number) {
  return 3_500 + Math.round(3_900 * entropy);
}

function idle(state: MonsteraState, now: number, entropy: number): MonsteraState {
  return {
    ...state,
    phase: { kind: 'idle' },
    gaze: centered,
    blinkUntil: null,
    nextBlinkAt: now + blinkInterval(entropy),
    nextGazeAt: now + gazeInterval(1 - entropy),
  };
}

function touchEmotion(entropy: number): Emotion {
  if (entropy < .16) return 'surprised';
  if (entropy > .76) return 'laughing';
  return 'touch';
}

function reactNow(state: MonsteraState, request: ReactionRequest, now: number): MonsteraState {
  const { event, entropy, speak, leafId } = request;
  const { priority, cooldown, poseTime, emotion } = patterns[event];
  const last = state.lastInteraction[event];
  if (last !== undefined && now - last < cooldown) return state;
  if (state.phase.kind === 'reaction' && state.phase.priority > priority) return state;

  const line = speak && now >= state.nextSpeechAt ? chooseLine(event, state.recentLines, entropy) : null;
  return {
    ...state,
    blinkUntil: null,
    lastInteraction: { ...state.lastInteraction, [event]: now },
    reactionSequence: state.reactionSequence + 1,
    phase: {
      kind: 'reaction',
      emotion: event === 'touch' ? touchEmotion(entropy) : emotion,
      priority,
      leafId: event === 'touch' ? leafId ?? 'hero' : null,
      stage: line ? 'pose' : 'settle',
      line,
      until: now + (line ? poseTime : Math.max(poseTime, 850)),
    },
  };
}

function react(state: MonsteraState, action: Extract<MonsteraAction, { type: 'react' }>): MonsteraState {
  const { event, now, replace, entropy, speak, leafId } = action;
  if (event === 'accessory') state = { ...state, accessory: !state.accessory };
  const passive = event === 'greeting' || event === 'return';
  const pending: ReactionRequest = { event, entropy, speak, leafId };
  if (state.phase.kind === 'sleeping') {
    return passive ? state : { ...state, phase: { kind: 'waking', until: now + wakeTime, pending } };
  }
  if (state.phase.kind === 'waking' && !replace) {
    if (passive || (state.phase.pending && patterns[state.phase.pending.event].priority > patterns[event].priority)) return state;
    return { ...state, phase: { ...state.phase, pending } };
  }
  if (!replace) return reactNow(state, pending, now);

  // A long, real-world return has already outlasted speech and return cooldowns.
  const returned = idle(state, now, entropy);
  return reactNow({
    ...returned,
    nextSpeechAt: now,
    lastInteraction: { ...returned.lastInteraction, return: undefined },
  }, pending, now);
}

function speechTime(line: DialogueLine) {
  return Math.min(4_450, Math.max(1_900, 850 + Math.max(line.en.length, line.ru.length) * 37));
}

function advance(state: MonsteraState, { now, entropy, idleMotion }: Extract<MonsteraAction, { type: 'advance' }>): MonsteraState {
  const { phase } = state;
  if (phase.kind === 'sleeping') return state;
  if (phase.kind === 'waking') {
    if (now < phase.until) return state;
    const awake = idle(state, now, entropy);
    return phase.pending ? reactNow(awake, phase.pending, now) : awake;
  }
  if (phase.kind === 'reaction') {
    if (now < phase.until) return state;
    if (phase.stage === 'pose' && phase.line) {
      return {
        ...state,
        nextSpeechAt: now + 2_450,
        recentLines: [...state.recentLines, phase.line.id].slice(-16),
        phase: { ...phase, stage: 'speech', until: now + speechTime(phase.line) },
      };
    }
    if (phase.stage === 'speech') {
      return { ...state, phase: { ...phase, stage: 'settle', until: now + 520 } };
    }
    return idle(state, now, entropy);
  }
  if (!idleMotion) return state;

  let updated = state;
  if (state.blinkUntil !== null && now >= state.blinkUntil) {
    updated = { ...updated, blinkUntil: null, nextBlinkAt: now + blinkInterval(entropy) };
  } else if (state.blinkUntil === null && now >= state.nextBlinkAt) {
    updated = { ...updated, blinkUntil: now + 125 };
  }
  if (now >= state.nextGazeAt) {
    const choices = gazeChoices.filter((gaze) => gaze !== state.gaze);
    const selection = choices[Math.min(choices.length - 1, Math.floor(entropy * choices.length))];
    return { ...updated, gaze: selection, nextGazeAt: now + gazeInterval(entropy) };
  }
  return updated;
}

function preview(state: MonsteraState, { emotion, now, entropy, speak }: Extract<MonsteraAction, { type: 'preview' }>): MonsteraState {
  if (emotion === 'idle') return idle(state, now, entropy);
  if (emotion === 'sleeping') return { ...state, phase: { kind: 'sleeping' }, blinkUntil: null, gaze: centered };
  if (emotion === 'waking') return { ...state, phase: { kind: 'waking', until: now + wakeTime, pending: null }, blinkUntil: null, gaze: centered };
  const line = emotion === 'talking' && speak ? chooseLine('greeting', state.recentLines, entropy) : null;
  return {
    ...state,
    blinkUntil: null,
    recentLines: line ? [...state.recentLines, line.id].slice(-16) : state.recentLines,
    phase: {
      kind: 'reaction', priority: 0, emotion, leafId: null, line,
      stage: line ? 'speech' : 'settle',
      until: now + (line ? speechTime(line) : previewTime[emotion]),
    },
  };
}

function clampGaze(number: number) {
  return Number.isFinite(number) ? Math.max(-1, Math.min(1, number)) : 0;
}

export function monsteraReducer(state: MonsteraState, action: MonsteraAction): MonsteraState {
  switch (action.type) {
    case 'react':
      return react(state, action);
    case 'advance':
      return advance(state, action);
    case 'gaze': {
      if (state.phase.kind === 'sleeping') return state;
      const { x, y } = action.gaze;
      const gaze = { x: clampGaze(x), y: clampGaze(y) };
      if (Math.abs(state.gaze.x - gaze.x) < .025 && Math.abs(state.gaze.y - gaze.y) < .025) return state;
      return { ...state, gaze, nextGazeAt: action.now + 5_500 };
    }
    case 'preview':
      return preview(state, action);
    case 'sleep':
      return state.phase.kind === 'sleeping'
        ? { ...state, phase: { kind: 'waking', until: action.now + wakeTime, pending: null } }
        : { ...state, phase: { kind: 'sleeping' }, blinkUntil: null, gaze: centered };
    case 'discard':
      return state.phase.kind === 'sleeping' ? state : idle(state, action.now, action.entropy);
    case 'silence': {
      const { phase } = state;
      if (phase.kind === 'waking' && phase.pending) {
        return { ...state, phase: { ...phase, pending: { ...phase.pending, speak: false } } };
      }
      if (phase.kind === 'reaction' && phase.line) {
        return { ...state, phase: { ...phase, line: null, stage: 'settle', until: action.now + 450 } };
      }
      return state;
    }
  }
}

export function scheduledTime(state: MonsteraState, idleMotion: boolean): number | null {
  const { phase } = state;
  if (phase.kind === 'reaction' || phase.kind === 'waking') return phase.until;
  if (phase.kind === 'sleeping' || !idleMotion) return null;
  return Math.min(state.blinkUntil ?? state.nextBlinkAt, state.nextGazeAt);
}

type PlaybackClock = { elapsed: number; since: number | null };

export const stoppedClock: PlaybackClock = { elapsed: 0, since: null };

export function playbackTime(clock: PlaybackClock, now: number) {
  return clock.elapsed + (clock.since === null ? 0 : Math.max(0, now - clock.since));
}

export function setPlaybackRunning(clock: PlaybackClock, running: boolean, now: number): PlaybackClock {
  if (running === (clock.since !== null)) return clock;
  return { elapsed: playbackTime(clock, now), since: running ? now : null };
}
