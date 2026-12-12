import type { DialogueLine } from './dialogue';
import { personalities, selectPersonalityLine } from './personalities';
import type { CharacterId, Emotion, Gaze, Interaction, PersonalityId } from './types';
import type { VisitorKind } from './visitors';

type ReactionRequest = {
  event: Interaction;
  entropy: number;
  speak: boolean;
  leafId?: string;
  visitorKind?: VisitorKind;
};

type ReactionPhase = {
  source?: Interaction;
  kind: 'reaction';
  emotion: Emotion;
  priority: number;
  leafId: string | null;
  startedAt: number;
  until: number;
  stage: 'pose' | 'speech' | 'settle';
  line: DialogueLine | null;
  keepIdleDeadline?: boolean;
};

type Phase = { kind: 'idle' } | { kind: 'sleeping' } | {
  kind: 'waking';
  until: number;
  pending: ReactionRequest | null;
} | ReactionPhase;

export type MonsteraState = {
  character: CharacterId;
  personality: PersonalityId;
  phase: Phase;
  gaze: Gaze;
  blinkUntil: number | null;
  nextBlinkAt: number;
  nextGazeAt: number;
  nextIdleLineAt: number;
  nextSpeechAt: number;
  recentLines: readonly string[];
  lastInteraction: Partial<Record<Interaction, number>>;
  recentTouches: readonly number[];
  lastBoundaryAt: number | null;
  reactionSequence: number;
  accessory: boolean;
};

export type MonsteraAction =
  | ({ type: 'react'; now: number; replace?: boolean } & ReactionRequest)
  | { type: 'advance'; now: number; entropy: number; idleMotion: boolean; idleSpeech?: boolean }
  | { type: 'gaze'; gaze: Gaze; now: number }
  | { type: 'preview'; emotion: Emotion; now: number; entropy: number; speak: boolean }
  | { type: 'sleep'; now: number }
  | { type: 'discard'; now: number; entropy: number }
  | { type: 'defer-idle'; now: number; entropy: number }
  | { type: 'silence'; now: number };

const patterns: Record<Interaction, { emotion: Emotion; priority: number; cooldown: number; poseTime: number }> = {
  greeting: { emotion: 'greeting', priority: 10, cooldown: 25_000, poseTime: 800 },
  return: { emotion: 'greeting', priority: 15, cooldown: 20_000, poseTime: 800 },
  touch: { emotion: 'touch', priority: 30, cooldown: 550, poseTime: 410 },
  photo: { emotion: 'surprised', priority: 40, cooldown: 1_350, poseTime: 700 },
  accessory: { emotion: 'thinking', priority: 40, cooldown: 650, poseTime: 780 },
  care: { emotion: 'joy', priority: 50, cooldown: 1_550, poseTime: 780 },
  bloom: { emotion: 'joy', priority: 60, cooldown: 2_100, poseTime: 900 },
  'new-leaf': { emotion: 'new-leaf', priority: 60, cooldown: 2_100, poseTime: 1_250 },
  visitor: { emotion: 'thinking', priority: 5, cooldown: 3_000, poseTime: 880 },
};

const gazeChoices: readonly Gaze[] = [
  { x: -.52, y: -.28 }, { x: .55, y: -.18 }, { x: -.29, y: .23 },
  { x: .32, y: .29 }, { x: 0, y: -.4 }, { x: .14, y: .09 },
];

const previewTime: Record<Emotion, number> = {
  idle: 0, greeting: 2_100, talking: 2_300, laughing: 2_180, joy: 2_200,
  sad: 2_450, annoyed: 2_250, surprised: 1_900, sleeping: 0, waking: 820,
  dancing: 3_300, touch: 1_750, thinking: 2_450, 'new-leaf': 3_050,
};

const quietPoseTime: Partial<Record<Emotion, number>> = {
  touch: 1_750, joy: 1_750, laughing: 1_750, 'new-leaf': 1_750,
  annoyed: 1_200, thinking: 1_300, surprised: 1_000,
};

const centered: Gaze = { x: 0, y: 0 };
const wakeTime = 820;

export function createMonsteraState(character: CharacterId = 'monti', personality: PersonalityId = 'native'): MonsteraState {
  const pace = personalities[character].idle;
  return {
    character, personality, phase: { kind: 'idle' }, gaze: centered, blinkUntil: null,
    nextBlinkAt: pace.blinkMin + 400, nextGazeAt: pace.gazeMin + 1_100, nextIdleLineAt: 57_000, nextSpeechAt: 0,
    recentLines: [], lastInteraction: {}, recentTouches: [], lastBoundaryAt: null, reactionSequence: 0, accessory: false,
  };
}

export const initialMonsteraState = createMonsteraState();

function blinkInterval(character: CharacterId, entropy: number) {
  const { blinkMin, blinkRange } = personalities[character].idle;
  return blinkMin + Math.round(blinkRange * entropy);
}

function gazeInterval(character: CharacterId, entropy: number) {
  const { gazeMin, gazeRange } = personalities[character].idle;
  return gazeMin + Math.round(gazeRange * entropy);
}

function idleSpeechInterval(entropy: number) {
  return 45_000 + Math.round(45_000 * entropy);
}

function idle(state: MonsteraState, now: number, entropy: number): MonsteraState {
  return {
    ...state,
    phase: { kind: 'idle' },
    gaze: centered,
    blinkUntil: null,
    nextBlinkAt: now + blinkInterval(state.character, entropy),
    nextGazeAt: now + gazeInterval(state.character, 1 - entropy),
    nextIdleLineAt: now + idleSpeechInterval(entropy),
  };
}

function touchResponse(state: MonsteraState, now: number, elapsed: number, entropy: number): { state: MonsteraState; emotion: Emotion | null } {
  const { cooldown, burstWindow, burstThreshold, boundaryRest, boundaryCooldown, affection, delight, reluctance } = personalities[state.character].touch;
  const sinceBoundary = state.lastBoundaryAt === null ? Infinity : now - state.lastBoundaryAt;
  if (sinceBoundary < boundaryRest) return { state, emotion: null };

  const recentTouches = [...state.recentTouches.filter((at) => now - at <= burstWindow), now].slice(-burstThreshold);
  const next = { ...state, recentTouches };
  const canSetBoundary = sinceBoundary >= boundaryCooldown;
  const rapid = canSetBoundary && recentTouches.length === burstThreshold && elapsed >= 260;
  if (!rapid && elapsed < cooldown) return { state: next, emotion: null };
  if (rapid || (canSetBoundary && entropy > reluctance)) {
    return { state: { ...next, recentTouches: [], lastBoundaryAt: now }, emotion: 'annoyed' };
  }
  if (entropy > delight) return { state: next, emotion: 'laughing' };
  return { state: next, emotion: entropy > affection ? 'joy' : 'touch' };
}

const cheerfulVisitor: Record<VisitorKind, Emotion> = {
  butterfly: 'touch', ladybug: 'laughing', dragonfly: 'surprised', firefly: 'joy',
};

function visitorEmotion(state: MonsteraState, entropy: number, kind?: VisitorKind): Emotion {
  if (kind) {
    return state.personality === 'cheerful' ? cheerfulVisitor[kind] : personalities[state.character].visitor[kind];
  }
  if (entropy < .4) return 'thinking';
  return entropy < .72 ? 'surprised' : 'touch';
}

function reactNow(state: MonsteraState, request: ReactionRequest, now: number): MonsteraState {
  const { event, entropy, speak, leafId, visitorKind } = request;
  const { priority, cooldown, poseTime, emotion } = patterns[event];
  const last = state.lastInteraction[event];
  if (state.phase.kind === 'reaction' && state.phase.priority > priority) return state;
  const elapsed = last === undefined ? Infinity : now - last;

  const touch = event === 'touch' ? touchResponse(state, now, elapsed, entropy) : null;
  if (touch ? touch.emotion === null : elapsed < cooldown) return touch?.state ?? state;

  const gesture = touch?.emotion ?? (event === 'visitor' ? visitorEmotion(state, entropy, visitorKind) : emotion);
  const speaks = speak && now >= state.nextSpeechAt && (event !== 'visitor' || entropy < .22);
  const line = speaks ? selectPersonalityLine({
    character: state.character, personality: state.personality, context: event,
    recent: state.recentLines, entropy, emotion: touch?.emotion ?? undefined, visitorKind,
  }) : null;
  const expression = line?.emotion ?? gesture;
  const duration = line ? (expression === 'annoyed' ? 280 : poseTime) : Math.max(poseTime, quietPoseTime[expression] ?? 850);
  return {
    ...(touch?.state ?? state),
    blinkUntil: null,
    lastInteraction: { ...state.lastInteraction, [event]: now },
    reactionSequence: state.reactionSequence + 1,
    phase: {
      kind: 'reaction',
      emotion: expression,
      source: event,
      priority,
      leafId: event === 'touch' ? leafId ?? 'hero' : null,
      stage: line ? 'pose' : 'settle',
      line,
      keepIdleDeadline: event === 'visitor' && line === null,
      startedAt: now,
      until: now + duration,
    },
  };
}

function react(state: MonsteraState, action: Extract<MonsteraAction, { type: 'react' }>): MonsteraState {
  const { event, now, replace, entropy, speak, leafId, visitorKind } = action;
  if (event === 'visitor' && state.phase.kind !== 'idle') return state;
  if (event === 'accessory') state = { ...state, accessory: !state.accessory };
  const passive = event === 'greeting' || event === 'return';
  const pending: ReactionRequest = { event, entropy, speak, leafId, visitorKind };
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

function advance(state: MonsteraState, { now, entropy, idleMotion, idleSpeech }: Extract<MonsteraAction, { type: 'advance' }>): MonsteraState {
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
      const duration = speechTime(phase.line);
      return {
        ...state,
        nextSpeechAt: now + 2_450,
        recentLines: [...state.recentLines, phase.line.id].slice(-16),
        phase: { ...phase, stage: 'speech', until: now + (phase.emotion === 'annoyed' ? Math.min(duration, 1_650) : duration) },
      };
    }
    if (phase.stage === 'speech') {
      return { ...state, phase: { ...phase, stage: 'settle', until: now + (phase.emotion === 'annoyed' ? 220 : 520) } };
    }
    const settled = idle(state, now, entropy);
    if (!phase.keepIdleDeadline) return settled;
    const nextIdleLineAt = state.nextIdleLineAt > now ? state.nextIdleLineAt : now + 2_800 + Math.round(1_600 * entropy);
    return { ...settled, nextIdleLineAt };
  }
  if (idleSpeech && state.personality === 'cheerful' && now >= state.nextIdleLineAt) {
    return sayIdleLine(state, now, entropy);
  }
  if (!idleMotion) return state;

  let updated = state;
  if (state.blinkUntil !== null && now >= state.blinkUntil) {
    updated = { ...updated, blinkUntil: null, nextBlinkAt: now + blinkInterval(state.character, entropy) };
  } else if (state.blinkUntil === null && now >= state.nextBlinkAt) {
    updated = { ...updated, blinkUntil: now + 125 };
  }
  if (now >= state.nextGazeAt) {
    const scale = personalities[state.character].idle.gazeScale;
    const choices = gazeChoices.map(({ x, y }) => ({ x: x * scale, y: y * scale }))
      .filter(({ x, y }) => x !== state.gaze.x || y !== state.gaze.y);
    const selection = choices[Math.min(choices.length - 1, Math.floor(entropy * choices.length))];
    return { ...updated, gaze: selection, nextGazeAt: now + gazeInterval(state.character, entropy) };
  }
  return updated;
}

function sayIdleLine(state: MonsteraState, now: number, entropy: number): MonsteraState {
  const nextIdleLineAt = now + idleSpeechInterval(entropy);
  if (now - state.nextIdleLineAt > 1_000 || now < state.nextSpeechAt) return { ...state, nextIdleLineAt };
  const line = selectPersonalityLine({ character: state.character, personality: state.personality, context: 'idle', recent: state.recentLines, entropy });
  if (!line) return { ...state, nextIdleLineAt };
  return {
    ...state, nextIdleLineAt, blinkUntil: null, nextSpeechAt: now + 2_450,
    recentLines: [...state.recentLines, line.id].slice(-16),
    phase: {
      kind: 'reaction', priority: 0, emotion: line.emotion ?? 'talking', leafId: null,
      startedAt: now, until: now + speechTime(line), stage: 'speech', line,
    },
  };
}

function preview(state: MonsteraState, { emotion, now, entropy, speak }: Extract<MonsteraAction, { type: 'preview' }>): MonsteraState {
  if (emotion === 'idle') return idle(state, now, entropy);
  if (emotion === 'sleeping') return { ...state, phase: { kind: 'sleeping' }, blinkUntil: null, gaze: centered };
  if (emotion === 'waking') return { ...state, phase: { kind: 'waking', until: now + wakeTime, pending: null }, blinkUntil: null, gaze: centered };
  const line = emotion === 'talking' && speak ? selectPersonalityLine({
    character: state.character, personality: state.personality, context: 'greeting', recent: state.recentLines, entropy,
  }) : null;
  return {
    ...state,
    blinkUntil: null,
    recentLines: line ? [...state.recentLines, line.id].slice(-16) : state.recentLines,
    phase: {
      kind: 'reaction', priority: 0, emotion, leafId: null, line, startedAt: now,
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
    case 'defer-idle':
      return state.personality === 'cheerful' ? { ...state, nextIdleLineAt: action.now + idleSpeechInterval(action.entropy) } : state;
    case 'silence': {
      const { phase } = state;
      if (phase.kind === 'waking' && phase.pending) {
        return { ...state, phase: { ...phase, pending: { ...phase.pending, speak: false } } };
      }
      if (phase.kind === 'reaction' && phase.line) {
        const until = Math.max(action.now + 450, phase.startedAt + (quietPoseTime[phase.emotion] ?? 850));
        return { ...state, phase: { ...phase, line: null, stage: 'settle', until } };
      }
      return state;
    }
  }
}

export function scheduledTime(state: MonsteraState, idleMotion: boolean, idleSpeech = false): number | null {
  const { phase } = state;
  if (phase.kind === 'reaction' || phase.kind === 'waking') return phase.until;
  if (phase.kind === 'sleeping') return null;
  const nextMotion = idleMotion ? Math.min(state.blinkUntil ?? state.nextBlinkAt, state.nextGazeAt) : Infinity;
  const nextLine = idleSpeech && state.personality === 'cheerful' ? state.nextIdleLineAt : Infinity;
  const next = Math.min(nextMotion, nextLine);
  return Number.isFinite(next) ? next : null;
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
