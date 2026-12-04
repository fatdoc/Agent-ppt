import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/endpoints', () => ({
  getProject: vi.fn(),
  updatePage: vi.fn(),
  updatePageDescription: vi.fn(),
  updatePageOutline: vi.fn(),
  updatePageAssets: vi.fn(),
}))

import * as api from '@/api/endpoints'
import { useProjectStore } from '@/store/useProjectStore'

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>
const serverPage = (id: string) => ({
  page_id: id, order_index: 0, status: 'DRAFT', assets: [],
  outline_content: { title: 'old', points: [] }, description_content: { text: `server ${id}` },
})
const text = (id: string) =>
  (useProjectStore.getState().currentProject!.pages.find((p) => p.id === id)!.description_content as any).text

describe('page autosave', () => {
  beforeEach(async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    Object.values(mocked).forEach((fn) => fn.mockReset().mockResolvedValue({ data: {} }))
    mocked.getProject.mockImplementation(async () => ({
      data: { project_id: 'p', status: 'DRAFT', pages: [serverPage('a'), serverPage('b')] },
    }))
    useProjectStore.setState({ pageSaveError: null, pageGeneratingTasks: {} })
    await useProjectStore.getState().syncProject('p')
  })
  afterEach(async () => {
    Object.values(mocked).forEach((fn) => fn.mockReset().mockResolvedValue({ data: {} }))
    await useProjectStore.getState().flushPageEdits()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('saves every page edited within one debounce window', async () => {
    const { updatePageLocal } = useProjectStore.getState()
    updatePageLocal('a', { description_content: { text: 'A' } })
    updatePageLocal('b', { description_content: { text: 'B' } })
    await vi.advanceTimersByTimeAsync(1000)
    expect(mocked.updatePageDescription).toHaveBeenCalledWith('p', 'a', { text: 'A' })
    expect(mocked.updatePageDescription).toHaveBeenCalledWith('p', 'b', { text: 'B' })
  })

  it('merges different fields of one page into one save', async () => {
    const { updatePageLocal } = useProjectStore.getState()
    updatePageLocal('a', { description_content: { text: 'A1' } })
    updatePageLocal('a', { assets: [{ material_id: 'm', role: 'must', note: '', material: null }] })
    updatePageLocal('a', { description_content: { text: 'A2' } })
    await vi.advanceTimersByTimeAsync(1000)
    expect(mocked.updatePageDescription.mock.calls).toEqual([['p', 'a', { text: 'A2' }]])
    expect(mocked.updatePageAssets).toHaveBeenCalledTimes(1)
  })

  it('does not let a sync overwrite unsaved edits', async () => {
    useProjectStore.getState().updatePageLocal('a', { description_content: { text: 'typing' } })
    await useProjectStore.getState().syncProject('p')
    expect(text('a')).toBe('typing')
    expect(text('b')).toBe('server b')
  })

  it('keeps saves of one page in order', async () => {
    let finishFirst: () => void = () => {}
    mocked.updatePageDescription.mockImplementationOnce(() => new Promise<any>((resolve) => { finishFirst = () => resolve({}) }))
    const { updatePageLocal, flushPageEdits } = useProjectStore.getState()
    updatePageLocal('a', { description_content: { text: 'first' } })
    await vi.advanceTimersByTimeAsync(1000)
    updatePageLocal('a', { description_content: { text: 'second' } })
    const flushed = flushPageEdits()
    await vi.advanceTimersByTimeAsync(0)
    expect(mocked.updatePageDescription).toHaveBeenCalledTimes(1)
    finishFirst()
    expect(await flushed).toBe(true)
    expect(mocked.updatePageDescription.mock.calls.map((call) => call[2].text)).toEqual(['first', 'second'])
  })

  it('keeps edits after a network failure and retries them', async () => {
    mocked.updatePageDescription.mockRejectedValueOnce(new Error('offline'))
    const { updatePageLocal, flushPageEdits } = useProjectStore.getState()
    updatePageLocal('a', { description_content: { text: 'keep me' } })
    expect(await flushPageEdits()).toBe(false)
    expect(useProjectStore.getState().pageSaveError).toBe('offline')
    expect(text('a')).toBe('keep me')
    expect(await flushPageEdits()).toBe(true)
    expect(mocked.updatePageDescription).toHaveBeenCalledTimes(2)
  })

  it('reports a rejected edit once, drops it and still saves the rest', async () => {
    mocked.updatePageAssets.mockRejectedValueOnce({ response: { status: 400, data: { error: { message: 'gone' } } } })
    const { updatePageLocal, flushPageEdits } = useProjectStore.getState()
    updatePageLocal('a', {
      description_content: { text: 'A' },
      assets: [{ material_id: 'deleted', role: 'must', note: '', material: null }],
    })
    expect(await flushPageEdits()).toBe(false)
    expect(useProjectStore.getState().pageSaveError).toBe('gone')
    expect(mocked.updatePageDescription).toHaveBeenCalledTimes(1)
    expect(useProjectStore.getState().currentProject!.pages[0].assets).toEqual([])
    expect(await flushPageEdits()).toBe(true)
    expect(mocked.updatePageAssets).toHaveBeenCalledTimes(1)
  })
})
