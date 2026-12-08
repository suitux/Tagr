import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { BulkDownloadForm } from './bulk-download-form'

const mocks = vi.hoisted(() => ({ error: vi.fn() }))
vi.mock('sonner', () => ({ toast: { error: mocks.error } }))

beforeEach(() => mocks.error.mockReset())

describe('bulk download form', () => {
  it('sends the selection to a hidden frame and reports server errors without navigating away', () => {
    const { container } = render(<BulkDownloadForm target={{ mode: 'ids', songIds: [1, 2] }} />)
    const form = container.querySelector('form')!
    const frame = screen.getByTitle('bulkEdit.download') as HTMLIFrameElement
    expect(form.target).toBe(frame.name)
    expect(form.querySelector('input')?.value).toBe('{"mode":"ids","songIds":[1,2]}')
    fireEvent.submit(form)
    frame.contentDocument!.body.textContent = '{"success":false,"error":"No songs selected"}'
    fireEvent.load(frame)
    expect(mocks.error).toHaveBeenCalledWith('No songs selected')
  })

  it('reports an unexpected response and ignores the initial frame load', () => {
    const { container } = render(<BulkDownloadForm target={{ mode: 'ids', songIds: [1] }} />)
    const frame = screen.getByTitle('bulkEdit.download') as HTMLIFrameElement
    fireEvent.load(frame)
    expect(mocks.error).not.toHaveBeenCalled()
    fireEvent.submit(container.querySelector('form')!)
    frame.contentDocument!.body.textContent = 'Unexpected error'
    fireEvent.load(frame)
    expect(mocks.error).toHaveBeenCalledWith('bulkEdit.downloadError')
  })
})
