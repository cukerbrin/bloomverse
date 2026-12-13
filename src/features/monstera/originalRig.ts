import type { CharacterId } from './types'
export type CompanionCharacter = Exclude<CharacterId, 'monti'>
/** Landing points on the original leaf, petal and flower in the 600 × 650 rig viewBox. */
export const ORIGINAL_VISITOR_ANCHORS: Record<CompanionCharacter, { x: number; y: number }> = {
  sana: { x: 388, y: 167 }, ivy: { x: 372, y: 69 }, zizi: { x: 433, y: 136 },
  lily: { x: 416, y: 315 }, arlo: { x: 419, y: 157 }, curly: { x: 360, y: 112 },
  gera: { x: 426, y: 141 },
  fred: { x: 465, y: 220 }, bella: { x: 440, y: 165 }, spike: { x: 343, y: 110 },
}
