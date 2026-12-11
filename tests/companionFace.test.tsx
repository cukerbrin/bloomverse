import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CompanionFace } from '../src/features/monstera/CompanionFace'
import type { CompanionCharacter } from '../src/features/monstera/originalRig'

describe.each<CompanionCharacter>(['fred', 'bella', 'spike'])('%s facial layers', character => {
  const props = { character, emotion: 'idle' as const, blinking: false, talking: false, gaze: { x: 0, y: 0 }, reducedMotion: false }
  it('keeps the original portrait visible until its skin underlay loads; failure does not expose incomplete eyes', () => {
    const view = render(<svg><CompanionFace {...props}/></svg>)
    expect(view.getByTestId('face-layers')).toHaveAttribute('visibility', 'hidden')
    fireEvent.error(view.getByTestId('face-skin-loader'))
    expect(view.getByTestId('face-layers')).toHaveAttribute('visibility', 'hidden')
    fireEvent.load(view.getByTestId('face-skin-loader'))
    expect(view.getByTestId('face-layers')).toHaveAttribute('visibility', 'visible')
  })
  it('renders distinct touch, surprise, sleeping and blink poses and respects reduced motion', () => {
    const view = render(<svg><CompanionFace {...props}/></svg>)
    fireEvent.load(view.getByTestId('face-skin-loader'))
    view.rerender(<svg><CompanionFace {...props} emotion="touch" talking/></svg>)
    expect(view.getByTestId('face-mouth')).toHaveAttribute('data-shape', 'smile')
    expect(view.getByTestId('companion-face')).toHaveAttribute('data-speaking', 'true')
    view.rerender(<svg><CompanionFace {...props} emotion="surprised"/></svg>)
    expect(view.getByTestId('face-mouth').querySelector('ellipse')).not.toBeNull()
    view.rerender(<svg><CompanionFace {...props} blinking/></svg>)
    expect(view.getByTestId('face-eye-0')).toHaveAttribute('data-closed', 'true')
    expect(view.getByTestId('face-eye-1')).toHaveAttribute('data-closed', 'true')
    view.rerender(<svg><CompanionFace {...props} blinking talking reducedMotion/></svg>)
    expect(view.getByTestId('face-eye-0')).toHaveAttribute('data-closed', 'false')
    expect(view.getByTestId('companion-face')).toHaveAttribute('data-speaking', 'false')
    view.rerender(<svg><CompanionFace {...props} emotion="sleeping" reducedMotion/></svg>)
    expect(view.getByTestId('face-eye-0')).toHaveAttribute('data-closed', 'true')
    expect(view.getByTestId('face-mouth')).toHaveAttribute('data-shape', 'rest')
  })
})
