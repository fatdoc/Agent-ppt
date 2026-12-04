import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh-CN' } }),
}))
vi.mock('@/api/endpoints', () => ({
  listMaterials: vi.fn(),
  updateMaterial: vi.fn(),
  uploadMaterial: vi.fn(),
  getProject: vi.fn(),
  updatePage: vi.fn(),
  updatePageDescription: vi.fn(),
  updatePageOutline: vi.fn(),
  updatePageAssets: vi.fn(),
}))

import * as api from '@/api/endpoints'
import { PageWorkbench } from '@/components/workbench/PageWorkbench'
import { applyLayout, editBody, editField, editTitle, getPageBody, getPageTitle, parseLayout, toPlainLines } from '@/components/workbench/pageContent'
import { useProjectStore } from '@/store/useProjectStore'

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>
const material = (id: string, extra = {}) => ({
  id, filename: `${id}.png`, url: `/files/${id}.png`, relative_path: '', created_at: '', project_id: 'p', name: id, ...extra,
})
const makePage = (id: string, text: string, extra = {}): any => ({
  id, page_id: id, order_index: 0, status: 'DRAFT', assets: [],
  outline_content: { title: `outline ${id}`, points: ['x'] }, description_content: { text }, ...extra,
})

describe('page content helpers', () => {
  it('edits the title in both the outline and the description the image model reads', () => {
    const page = makePage('a', '页面标题：旧标题\n第一行\n第二行', {})
    page.description_content.ppt_to_ppt_reference = { page: 3 }
    expect(getPageTitle(page)).toBe('旧标题')
    expect(getPageBody(page)).toBe('第一行\n第二行')
    const next = editTitle(page, '新标题') as any
    expect(next.outline_content).toEqual({ title: '新标题', points: ['x'] })
    expect(next.description_content.text).toBe('页面标题：新标题\n第一行\n第二行')
    expect(next.description_content.ppt_to_ppt_reference).toEqual({ page: 3 })
  })

  it('adds a title line only when the title is edited', () => {
    const page = makePage('a', '正文')
    expect(getPageTitle(page)).toBe('outline a')
    expect((editBody(page, '新正文') as any).description_content.text).toBe('新正文')
    expect((editTitle(page, 'T') as any).description_content.text).toBe('页面标题：T\n正文')
  })

  it('converts legacy descriptions without losing fields', () => {
    const page = makePage('a', '')
    page.description_content = { title: 'x', text_content: ['一', '二'], layout_suggestion: '上下' }
    const next = (editField(page, '视觉焦点', '产品') as any).description_content
    expect(next.text).toBe('一\n二')
    expect(next.extra_fields).toEqual({ 排版布局: '上下', 视觉焦点: '产品' })
    expect(next.text_content).toBeUndefined()
  })

  it('recognizes and switches layouts while keeping the details', () => {
    expect(parseLayout('左文右图，图占三分之二')).toEqual({ key: 'split', detail: '图占三分之二' })
    expect(parseLayout('左侧要点，右侧表格').key).toBeNull()
    expect(parseLayout('左文右图片很多').key).toBeNull()
    expect(applyLayout('左文右图。图占三分之二', 'full', 'zh')).toBe('大图铺底。图占三分之二')
    expect(applyLayout('左侧要点', 'columns', 'zh')).toBe('三栏并列。左侧要点')
    expect(applyLayout('大图铺底。留白', null, 'zh')).toBe('留白')
  })

  it('strips markdown for the sketch', () => {
    expect(toPlainLines('## 标题\n- **要点**\n\n![图](/files/a.png)\n1. 步骤')).toEqual(['标题', '要点', '步骤'])
  })
})

describe('PageWorkbench', () => {
  const showToast = vi.fn()
  const Host = () => {
    const project = useProjectStore((state) => state.currentProject)!
    return (
      <PageWorkbench
        project={project} fieldNames={['排版布局', '演讲者备注']} imagePromptFields={['排版布局']}
        isAiRefining={false} onRegenerate={vi.fn()} showToast={showToast}
      />
    )
  }
  const page = (id: string) => useProjectStore.getState().currentProject!.pages.find((p) => p.id === id)!
  const library = () => screen.getByRole('region', { name: '资产库' })
  const openLibrary = () => fireEvent.click(screen.getByRole('button', { name: '从资产库选' }))

  beforeEach(() => {
    showToast.mockReset()
    Object.values(mocked).forEach((fn) => fn.mockReset().mockResolvedValue({ data: {} }))
    mocked.listMaterials.mockResolvedValue({ data: { materials: [
      material('产品', { kind: 'object' }),
      material('标志', { kind: 'logo', project_id: null }),
      material('别处', { project_id: 'other', project_title: '秋季培训' }),
      material('矢量', { filename: 'v.svg' }),
    ] } })
    // A fake server that remembers saves, because autosave re-syncs the project.
    const server: any = {
      id: 'p', project_id: 'p', status: 'DRAFT', image_aspect_ratio: '16:9',
      pages: [makePage('a', '页面标题：第一页\n正文一'), makePage('b', '')],
    }
    const saveAs = (field: string) => async (_project: string, id: string, value: any) => {
      server.pages = server.pages.map((item: any) => (item.id === id ? { ...item, [field]: value } : item))
      return { data: {} }
    }
    mocked.updatePageDescription.mockImplementation(saveAs('description_content'))
    mocked.updatePageOutline.mockImplementation(saveAs('outline_content'))
    mocked.updatePageAssets.mockImplementation(saveAs('assets'))
    mocked.getProject.mockImplementation(async () => ({ data: { ...server } }))
    useProjectStore.setState({ currentProject: { ...server } })
  })

  // Pending saves must not leak into the next test.
  afterEach(async () => {
    await act(async () => { await useProjectStore.getState().flushPageEdits() })
  })

  it('adds and removes library assets and scopes them by project', async () => {
    render(<Host />)
    openLibrary()
    fireEvent.click(await screen.findByRole('button', { name: '加到这页：产品' }))
    expect(page('a').assets).toMatchObject([{ material_id: '产品', role: 'must', note: '' }])
    expect(within(library()).queryByText('标志')).toBeNull()
    expect(screen.getByRole('button', { name: '加到这页：矢量' })).toBeDisabled()

    fireEvent.click(within(library()).getByRole('button', { name: '通用' }))
    expect(within(library()).getByText('标志')).toBeInTheDocument()
    fireEvent.click(within(library()).getByRole('button', { name: '全部项目' }))
    expect(within(library()).getByText('秋季培训')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '从这页移除：产品' }))
    expect(page('a').assets).toEqual([])
  })

  it('sets role and note, reorders, and shows style references as a badge', async () => {
    render(<Host />)
    openLibrary()
    fireEvent.click(await screen.findByRole('button', { name: '加到这页：产品' }))
    fireEvent.click(within(library()).getByRole('button', { name: '通用' }))
    fireEvent.click(screen.getByRole('button', { name: '加到这页：标志' }))
    fireEvent.change(screen.getByLabelText('图1 的用法说明'), { target: { value: '放右侧' } })
    fireEvent.click(screen.getByRole('button', { name: '把图2 前移' }))
    expect(page('a').assets!.map((a) => [a.material_id, a.note])).toEqual([['标志', ''], ['产品', '放右侧']])

    fireEvent.click(within(screen.getAllByTestId('page-asset')[0]).getByRole('button', { name: '风格' }))
    expect(page('a').assets![0].role).toBe('style')
    expect(within(screen.getByTestId('layout-sketch')).getByText('风格参考：标志')).toBeInTheDocument()
  })

  it('edits text per page and keeps what the user is typing when the server tidies it', () => {
    render(<Host />)
    const body = screen.getByLabelText('页面文字') as HTMLTextAreaElement
    fireEvent.focus(body)
    fireEvent.change(body, { target: { value: '新正文\n' } })
    expect((page('a').description_content as any).text).toBe('页面标题：第一页\n新正文\n')
    // The server trims the trailing newline while the field still has focus.
    act(() => useProjectStore.getState().updatePageLocal('a', { description_content: { text: '页面标题：第一页\n新正文' } }))
    expect(body.value).toBe('新正文\n')
    fireEvent.blur(body)
    expect(body.value).toBe('新正文')

    fireEvent.click(screen.getByRole('button', { name: '第 2 页：outline b' }))
    expect((screen.getByLabelText('页面文字') as HTMLTextAreaElement).value).toBe('')
    expect((page('a').description_content as any).text).toContain('新正文')
  })

  it('switches layout through the layout field', () => {
    render(<Host />)
    fireEvent.click(screen.getByRole('button', { name: '三栏并列' }))
    expect((page('a').description_content as any).extra_fields['排版布局']).toBe('三栏并列')
    expect(screen.getByTestId('layout-sketch')).toHaveAttribute('data-layout', 'columns')
    fireEvent.click(screen.getByRole('button', { name: '三栏并列' }))
    expect(screen.getByTestId('layout-sketch')).toHaveAttribute('data-layout', 'auto')
  })

  it('uploads to the page where the upload started and reports failures', async () => {
    let finish: (value: any) => void = () => {}
    mocked.uploadMaterial
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
      .mockRejectedValueOnce(new Error('boom'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<Host />)
    const file = (name: string, type: string) => new File(['x'], name, { type })
    fireEvent.change(screen.getByTestId('page-asset-upload'), {
      target: { files: [file('1.png', 'image/png'), file('2.png', 'image/png'), file('3.svg', 'image/svg+xml')] },
    })
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'warning' }))
    fireEvent.click(screen.getByRole('button', { name: '第 2 页：outline b' }))
    finish({ data: material('新图') })
    await waitFor(() => expect(page('a').assets).toHaveLength(1))
    expect(page('b').assets).toEqual([])
    await waitFor(() => expect(showToast).toHaveBeenCalledWith({ message: '1 张图片上传失败', type: 'error' }))
    expect(mocked.uploadMaterial).toHaveBeenCalledTimes(2)
  })

  it('switches the right panel and keeps the library filters', async () => {
    render(<Host />)
    expect(screen.queryByRole('region', { name: '资产库' })).toBeNull()
    expect(screen.getByRole('region', { name: '文字与视觉' })).toBeInTheDocument()
    openLibrary()
    expect(screen.queryByRole('region', { name: '文字与视觉' })).toBeNull()
    fireEvent.change(screen.getByLabelText('搜索资产名称'), { target: { value: '产品' } })
    const panels = screen.getByRole('group', { name: '编辑面板' })
    fireEvent.click(within(panels).getByRole('button', { name: '文字与视觉' }))
    fireEvent.click(within(panels).getByRole('button', { name: '资产库' }))
    expect(screen.getByLabelText('搜索资产名称')).toHaveValue('产品')
  })

  it('enforces the per-page limit', async () => {
    useProjectStore.getState().updatePageLocal('a', {
      assets: Array.from({ length: 8 }, (_, i) => ({ material_id: `m${i}`, role: 'must', note: '', material: material(`m${i}`) })),
    })
    render(<Host />)
    openLibrary()
    fireEvent.click(await screen.findByRole('button', { name: '加到这页：产品' }))
    expect(page('a').assets).toHaveLength(8)
    expect(showToast).toHaveBeenCalledWith({ message: '每页最多指定 8 张图', type: 'warning' })
  })

  it('saves an asset name and type on the asset itself', async () => {
    mocked.updateMaterial.mockImplementation(async (id: string, patch: any) => ({ data: { id, ...patch } }))
    render(<Host />)
    openLibrary()
    fireEvent.click(await screen.findByRole('button', { name: '加到这页：产品' }))
    const name = screen.getByLabelText('图1 的名称')
    fireEvent.focus(name)
    fireEvent.change(name, { target: { value: 'Brew Go' } })
    expect(mocked.updateMaterial).not.toHaveBeenCalled()
    fireEvent.blur(name)
    expect(mocked.updateMaterial).toHaveBeenCalledWith('产品', { name: 'Brew Go' })
    fireEvent.change(screen.getByLabelText('图1 的类型'), { target: { value: 'person' } })
    expect(mocked.updateMaterial).toHaveBeenCalledWith('产品', { kind: 'person' })
    expect(await within(library()).findByText('Brew Go')).toBeInTheDocument()
  })
})
