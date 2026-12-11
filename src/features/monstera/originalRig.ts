export type CompanionCharacter = 'fred' | 'bella' | 'spike'
/** Landing points on the original leaf, petal and flower in the 600 × 650 rig viewBox. */
export const ORIGINAL_VISITOR_ANCHORS: Record<CompanionCharacter, { x: number; y: number }> = {
  fred: { x: 465, y: 220 }, bella: { x: 440, y: 165 }, spike: { x: 343, y: 110 },
}
