/** Layer order and anchors are in the rig's 600 × 650 viewBox. */
export const MONSTERA_VIEWBOX = '0 0 600 650'
/** Landing coordinates in the hero leaf's 600 × 650 rig space. */
export const MONSTERA_VISITOR_ANCHOR = { x: 435, y: 310 } as const
export const MONSTERA_LEAVES = [
  { id: 'rear-left', x: 16, y: 35, width: 250, pivot: [116, 266], z: 1, phase: -1.4 },
  { id: 'rear-right', x: 337, y: 40, width: 250, pivot: [487, 271], z: 2, phase: -3.2 },
  { id: 'hero', x: 125, y: 146, width: 350, pivot: [295, 475], z: 3, phase: -2.1 },
  { id: 'front-left', x: 5, y: 286, width: 213, pivot: [91, 479], z: 4, phase: -4.5 },
  { id: 'front-right', x: 382, y: 286, width: 213, pivot: [510, 479], z: 5, phase: -0.5 },
] as const
export type MonsteraLeafId = (typeof MONSTERA_LEAVES)[number]['id']
export const clampGaze = (value: number) => Math.max(-1, Math.min(1, value))
