import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Home } from '@/pages/Home';
import { pptExamples } from '@/config/pptExamples';

const mocks = vi.hoisted(() => ({
  initializeProject: vi.fn(),
  show: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: {
      language: 'zh',
      changeLanguage: vi.fn(),
    },
  }),
}));

vi.mock('@/hooks/useT', () => ({
  useT: () => (key: string) => {
    const values: Record<string, string> = {
      'nav.materialGenerate': '素材生成',
      'nav.materialCenter': '素材中心',
      'nav.history': '历史项目',
      'nav.settings': '设置',
      'settings.language.label': '界面语言',
      'settings.theme.label': '主题模式',
      'settings.theme.light': '浅色',
      'settings.theme.dark': '深色',
      'settings.theme.system': '跟随系统',
      'home.title': '兰台',
      'home.subtitle': '把 PPT 生产变成可接入、可编排、可校验、可交付的 Harness 工程',
      'home.tagline': '兰台·PPT Agent',
      'home.features.oneClick': '材料接入 Harness',
      'home.features.naturalEdit': 'Agent 编排结构',
      'home.features.regionEdit': '风格验证 Gate',
      'home.features.export': '稳定交付 PPTX/PDF',
      'home.tabs.no_think': '主题生成',
      'home.tabs.agent': 'Harness Agent',
      'home.tabs.idea': '一句话生成',
      'home.tabs.outline': '输入大纲',
      'home.tabs.description': '从描述生成',
      'home.tabs.ppt_renovation': 'PPT 翻新',
      'home.tabs.ppt_to_ppt': 'PPT 仿写',
      'home.tabDescriptions.no_think': '输入主题和约束，兰台自动搭建结构、页面描述与视觉初稿',
      'home.tabDescriptions.agent': '先生成可编辑计划和风格验证页，确认 Gate 后再批量生成图片',
      'home.tabDescriptions.idea': '输入你的想法，AI 将为你生成完整的 PPT',
      'home.tabDescriptions.outline': '已有大纲？直接粘贴，逐页描述可选填写，也可以稍后由 AI 生成',
      'home.tabDescriptions.description': '已有完整描述？AI 将自动解析并直接生成图片，跳过大纲步骤',
      'home.tabDescriptions.ppt_renovation': '上传已有的 PDF/PPTX 文件，兰台解析旧稿并按 Harness 链路重构页面',
      'home.tabDescriptions.ppt_to_ppt': '上传参考 PPT，再输入你的内容，兰台将结构、表达和视觉约束接入生成链路',
      'home.placeholders.no_think': '例如：AI 工具入门培训，要求先讲价值再讲操作',
      'home.placeholders.agent': '例如：面向投资人的 AI 教育产品融资路演',
      'home.placeholders.idea': '例如：生成一份关于 AI 发展史的演讲 PPT',
      'home.placeholders.outline': '粘贴你的 PPT 大纲（必填）...',
      'home.placeholders.description': '粘贴你的完整页面描述...',
      'home.placeholders.ppt_to_ppt': '粘贴你的项目内容、工作材料、比赛说明或交付约束...',
      'home.content.descriptionLabel': '逐页描述（选填）',
      'home.content.descriptionPlaceholder': '按“第 1 页”逐页填写页面文字、信息层级、排版布局和演讲者备注，页数与大纲一致',
      'home.content.descriptionHint': '逐页描述包含页面文字、信息层级和排版布局；演讲者备注独立保存，不参与生图。全局视觉风格由上方风格模板控制。',
      'home.content.emptyOutlineTip': '还没有大纲？可以先用“主题生成”自动生成完整结构',
      'home.content.generateDescriptions': '根据大纲生成逐页描述',
      'home.generation.title': '生成管线',
      'home.generation.fast': '标准生成',
      'home.generation.fastHint': '直接进入大纲、描述和生图流程，速度更快',
      'home.generation.harness': '结构化 Harness',
      'home.generation.harnessHint': '增加计划、校验和页面组织，质量更稳',
      'home.generation.templateLabel': 'Harness 场景包',
      'home.generation.packs.paper_operators.label': '纸片人 Paper Operators',
      'home.generation.packs.paper_operators.hint': '隐喻执行者叙事，默认纸模舞台视觉',
      'home.generation.packs.lecture_deck.label': '课程讲义',
      'home.generation.packs.lecture_deck.hint': '教学结构，默认讲义板书视觉',
      'home.generation.packs.product_launch.label': '产品发布会',
      'home.generation.packs.product_launch.hint': '产品图主视觉，默认深色舞台视觉',
      'home.generation.packs.consulting_report.label': '咨询汇报',
      'home.generation.packs.consulting_report.hint': '结论先行，默认深蓝灰咨询版式',
      'home.generation.visualHint': '场景包自带默认视觉；上传模板图整体替换视觉，风格描述优先生效。',
      'home.examples.outline': pptExamples.zh.outline,
      'home.examples.description': pptExamples.zh.description,
      'home.noThink.scenario': '使用场景',
      'home.noThink.density': '内容密度',
      'home.noThink.pageCount': 'PPT页数',
      'home.noThink.styleTemplate': '风格倾向',
      'home.noThink.styleAuto': '不指定（按内容决定）',
      'home.noThink.styleControlled': '已由上方视觉来源接管，主题生成不再注入风格。',
      'home.noThink.extraInstruction': '额外要求',
      'home.noThink.extraPlaceholder': '例如：适合新员工，避免技术细节过深',
      'home.template.title': '选择风格模板',
      'home.template.useTextStyle': '使用文字描述风格',
      'home.actions.selectFile': '选择参考文件',
      'home.actions.parsing': '解析中...',
      'home.pptToPpt.uploadHint': '点击或拖拽上传参考 PDF / PPTX 文件',
      'home.pptToPpt.formatHint': '参考文件用于学习结构、版式和表达方式',
      'home.pptToPpt.styleSource': '生成风格',
      'home.pptToPpt.reuseReferenceStyle': '复用参考 PPT 风格',
      'home.pptToPpt.chooseStyleTemplate': '选择风格模板',
      'common.next': '下一步',
    };
    return values[key] || key;
  },
}));

vi.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    theme: 'light',
    isDark: false,
    setTheme: vi.fn(),
  }),
}));

vi.mock('@/store/useProjectStore', () => ({
  useProjectStore: () => ({
    initializeProject: mocks.initializeProject,
    isGlobalLoading: false,
  }),
}));

vi.mock('@/api/endpoints', () => ({
  listUserTemplates: vi.fn().mockResolvedValue({ data: {} }),
  uploadReferenceFile: vi.fn(),
  associateFileToProject: vi.fn(),
  triggerFileParse: vi.fn(),
  associateMaterialsToProject: vi.fn(),
  createPptRenovationProject: vi.fn(),
  createPptToPptProject: vi.fn(),
}));

vi.mock('@/components/shared/MarkdownTextarea', () => ({
  MarkdownTextarea: React.forwardRef((props: any, _ref) => (
    <div>
      <textarea
        placeholder={props.placeholder}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
      {props.toolbarLeft}
      {props.toolbarRight}
    </div>
  )),
}));

vi.mock('@/components/shared/TemplateSelector', () => ({
  TemplateSelector: () => <div data-testid="template-selector" />,
  getTemplateFile: vi.fn(),
}));

vi.mock('@/components/shared', () => ({
  Button: ({ children, icon, loading: _loading, variant: _variant, size: _size, ...props }: any) => <button {...props}>{icon}{children}</button>,
  Card: ({ children, className }: any) => <section className={className}>{children}</section>,
  useToast: () => ({ show: mocks.show, ToastContainer: () => null }),
  MaterialGeneratorModal: () => null,
  MaterialCenterModal: () => null,
  MaterialSelector: () => null,
  ReferenceFileList: () => null,
  ReferenceFileSelector: () => null,
  FilePreviewModal: () => null,
  Footer: () => null,
  GithubRepoCard: () => null,
  TextStyleSelector: () => null,
}));

describe('Home no-think mode', () => {
  beforeEach(() => {
    mocks.initializeProject.mockReset();
    mocks.show.mockReset();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('shows the NoThink workbench and option controls by default', async () => {
    render(<Home />);

    expect(screen.getByRole('button', { name: '主题生成' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '兰台 工作台' })).toBeInTheDocument();
    expect(screen.getByText('使用场景')).toBeInTheDocument();
    expect(screen.getByText('内容密度')).toBeInTheDocument();
    expect(screen.getByText('PPT页数')).toBeInTheDocument();
    expect(screen.getByText('风格倾向')).toBeInTheDocument();
    expect(screen.getByLabelText('风格倾向')).toHaveValue('');
    expect(screen.getByRole('spinbutton')).toHaveValue(10);
    expect(screen.queryByText('色调')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '下一步' })).toBeInTheDocument();
  });

  it('shows generation mode controls before style controls', () => {
    render(<Home />);

    expect(screen.getByText('生成管线')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /标准生成/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /结构化 Harness/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /结构化 Harness/ }));

    expect(screen.getByText('Harness 场景包')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /纸片人 Paper Operators/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /课程讲义/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /产品发布会/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /咨询汇报/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /咨询汇报/ }));
    expect(screen.getByRole('button', { name: /咨询汇报/ })).toHaveAttribute('aria-pressed', 'true');

    // Harness 模式下风格模板区仍然可用（模板图替换视觉、风格文字优先于默认视觉）
    expect(screen.getByText('选择风格模板')).toBeInTheDocument();
  });

  it('does not render the header help entry', () => {
    render(<Home />);

    expect(screen.queryByRole('button', { name: '帮助' })).not.toBeInTheDocument();
  });

  it('keeps focused top-level entries and includes PPT to PPT as its own mode', () => {
    render(<Home />);

    expect(screen.getByRole('button', { name: '主题生成' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '输入大纲' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PPT 仿写' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PPT 翻新' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '一句话生成' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '从描述生成' })).not.toBeInTheDocument();
  });

  it('shows the PPT to PPT reference upload and user content input', () => {
    render(<Home />);

    fireEvent.click(screen.getByRole('button', { name: 'PPT 仿写' }));

    expect(screen.getByText('点击或拖拽上传参考 PDF / PPTX 文件')).toBeInTheDocument();
    expect(screen.getByText('参考文件用于学习结构、版式和表达方式')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('粘贴你的项目内容、工作材料、比赛说明或交付约束...')).toBeInTheDocument();
  });

  it('lets PPT to PPT choose between reference style and a style template', () => {
    render(<Home />);

    fireEvent.click(screen.getByRole('button', { name: 'PPT 仿写' }));

    expect(screen.getByText('生成风格')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '复用参考 PPT 风格' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '选择风格模板' })).toBeInTheDocument();
    expect(screen.queryByTestId('template-selector')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '选择风格模板' }));

    expect(screen.getByTestId('template-selector')).toBeInTheDocument();
  });

  it('requires an outline in content generation and shows the NoThink empty-state hint', () => {
    render(<Home />);

    fireEvent.click(screen.getByRole('button', { name: '输入大纲' }));
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));

    expect(mocks.show).toHaveBeenCalledWith({
      message: '还没有大纲？可以先用“主题生成”自动生成完整结构',
      type: 'error',
    });
    expect(mocks.initializeProject).not.toHaveBeenCalled();
  });

  it('shows optional page descriptions for content generation', () => {
    render(<Home />);

    fireEvent.click(screen.getByRole('button', { name: '输入大纲' }));

    expect(screen.getByText('逐页描述（选填）')).toBeInTheDocument();
    expect(screen.getByText('逐页描述包含页面文字、信息层级和排版布局；演讲者备注独立保存，不参与生图。全局视觉风格由上方风格模板控制。')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('按“第 1 页”逐页填写页面文字、信息层级、排版布局和演讲者备注，页数与大纲一致')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '根据大纲生成逐页描述' })).toBeInTheDocument();
  });

  it('inserts the paired samples including editable speaker notes', () => {
    render(<Home />);
    fireEvent.click(screen.getByRole('button', { name: '输入大纲' }));
    fireEvent.click(screen.getByRole('button', { name: 'home.examples.fillOutline' }));
    fireEvent.click(screen.getByRole('button', { name: 'home.examples.fillDescription' }));
    expect(screen.getByPlaceholderText('粘贴你的 PPT 大纲（必填）...')).toHaveValue(pptExamples.zh.outline);
    expect(screen.getByPlaceholderText('按“第 1 页”逐页填写页面文字、信息层级、排版布局和演讲者备注，页数与大纲一致')).toHaveValue(pptExamples.zh.description);
  });

  it('does not force a style tendency and submits the typed PPT page count', async () => {
    render(<Home />);

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));

    await waitFor(() => expect(mocks.initializeProject).toHaveBeenCalled());
    const args = mocks.initializeProject.mock.calls[0];

    expect(args[0]).toBe('no_think');
    expect(args[6]).toEqual(expect.objectContaining({
      scenario: '工作汇报',
      density: '精炼要点版',
      page_count: '12页',
      style_template: undefined,
    }));
    expect(args[6]).not.toHaveProperty('color_tone');
  });

  it('submits a style tendency only after the user explicitly chooses one', async () => {
    render(<Home />);

    fireEvent.change(screen.getByLabelText('风格倾向'), { target: { value: '创意渐变' } });
    fireEvent.click(screen.getByRole('button', { name: '下一步' }));

    await waitFor(() => expect(mocks.initializeProject).toHaveBeenCalled());
    expect(mocks.initializeProject.mock.calls[0][6]).toEqual(expect.objectContaining({
      style_template: '创意渐变',
    }));
  });
});
