import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import en from '@/i18n/locales/en/translation.json'
import { EarnJarsExplainer } from './EarnJarsExplainer'
import { EARN_JARS_EXPLAINER_POINTS } from './earnJarsExplainerPoints'

const h = vi.hoisted(() => ({ allJars: true }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('@/hooks/useFeatures', () => ({
  useFeatures: () => ({ isFeatureSupported: (name: string) => name === 'xbt_maker_all_jars' && h.allJars }),
}))

describe('EarnJarsExplainer', () => {
  it('is collapsed and shows every point when opened', () => {
    render(<EarnJarsExplainer />)

    const trigger = screen.getByRole('button', { name: 'earn.jars_explainer.title' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('earn.jars_explainer.point_one_jar')).not.toBeInTheDocument()

    fireEvent.click(trigger)

    for (const key of EARN_JARS_EXPLAINER_POINTS) {
      expect(screen.getByText(`earn.jars_explainer.${key}`)).toBeInTheDocument()
    }
  })

  it('leaves out the all-jars point with an engine without that switch', () => {
    h.allJars = false
    render(<EarnJarsExplainer />)
    fireEvent.click(screen.getByRole('button', { name: 'earn.jars_explainer.title' }))
    expect(screen.getByText('earn.jars_explainer.point_jar0')).toBeInTheDocument()
    expect(screen.queryByText('earn.jars_explainer.point_all_jars')).not.toBeInTheDocument()
    h.allJars = true
  })

  it('has an English text for every point', () => {
    const texts = en.earn.jars_explainer as Record<string, string>
    for (const key of ['title', ...EARN_JARS_EXPLAINER_POINTS]) {
      expect(texts[key]).toBeTruthy()
    }
  })
})
