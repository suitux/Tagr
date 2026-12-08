import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SettingsModal } from './settings-modal'

const session = vi.hoisted(() => ({ role: 'listener' }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { role: session.role } } }) }))
vi.mock('@/hooks/use-breakpoint', () => ({ useBreakpoint: () => 'desktop' }))
vi.mock('./components/analysis-settings', () => ({ AnalysisSettings: () => <div>Analysis settings content</div> }))
vi.mock('./components/detail-panel-settings', () => ({ DetailPanelSettings: () => null }))
vi.mock('./components/insights-settings', () => ({ InsightsSettings: () => null }))
vi.mock('./components/language-settings', () => ({ LanguageSettings: () => null }))
vi.mock('./components/listenbrainz-settings', () => ({ ListenBrainzSettings: () => null }))
vi.mock('./components/song-list-settings', () => ({ SongListSettings: () => null }))
vi.mock('./components/trash-settings', () => ({ TrashSettings: () => null }))
vi.mock('./components/users-settings/users-settings', () => ({ UsersSettings: () => null }))

describe('analysis settings permissions', () => {
  it.each(['admin', 'tagger'])('%s can access audio analysis settings', role => {
    session.role = role
    render(<SettingsModal open onOpenChange={vi.fn()} section='analysis' />)
    expect(screen.getByRole('tab', { name: 'settings.sections.analysis' })).toBeInTheDocument()
    expect(screen.getByText('Analysis settings content')).toBeInTheDocument()
  })

  it('does not expose the section to a listener even when requested directly', () => {
    session.role = 'listener'
    render(<SettingsModal open onOpenChange={vi.fn()} section='analysis' />)
    expect(screen.queryByRole('tab', { name: 'settings.sections.analysis' })).not.toBeInTheDocument()
    expect(screen.queryByText('Analysis settings content')).not.toBeInTheDocument()
  })
})
