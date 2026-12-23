import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import en from '@/i18n/locales/en/translation.json'
import { EarnJarsExplainer } from './EarnJarsExplainer'
import { EARN_JARS_EXPLAINER_POINTS } from './earnJarsExplainerPoints'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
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

  it('has an English text for every point', () => {
    const texts = en.earn.jars_explainer as Record<string, string>
    for (const key of ['title', ...EARN_JARS_EXPLAINER_POINTS]) {
      expect(texts[key]).toBeTruthy()
    }
  })
})
