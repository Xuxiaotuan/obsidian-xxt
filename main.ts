import { App, Editor, MarkdownView, Modal, Notice, Plugin, PluginSettingTab, Setting, ItemView, WorkspaceLeaf, TFile, normalizePath } from 'obsidian';
import { DeepSeekTranslator, TranslationRequest } from './translator';
import { UnifiedTranslator } from './unified-translator';
import { TranslationBubble, LoadingIndicator } from './ui-components';
import { parseStudyPlanMarkdown } from './parser/markdownParser';
import { generateICS } from './exporter/icsExporter';
import { DEFAULT_STUDY_PLAN_SETTINGS, StudyPlanSettings, StudyTask } from './studyplan-types';
import { STUDY_PLAN_VIEW_TYPE, StudyPlanView } from './views/StudyPlanView';
import { StudyPlanSettingsTab } from './settings/StudyPlanSettingsTab';

/**
 * 翻译插件设置接口
 * 定义了插件的所有配置选项
 */
interface TranslatorPluginSettings {
	/** 模型类型 */
	modelType: 'deepseek' | 'local-qwen';
	/** DeepSeek API密钥 */
	deepseekApiKey: string;
	/** 本地模型地址 */
	localModelUrl: string;
	/** 本地模型名称 */
	localModelName: string;
	/** 本地模型API密钥（可选） */
	localApiKey: string;
	/** 源语言设置 (auto/Chinese/English) */
	sourceLanguage: string;
	/** 目标语言设置 (Chinese/English) */
	targetLanguage: string;
	/** 是否启用自动翻译 */
	autoTranslate: boolean;
	/** 是否显示工具栏快捷按钮 */
	showShortcut: boolean;
	/** 是否显示右侧翻译面板 */
	showTranslatorPanel: boolean;
	/** 学习计划相关设置 */
	studyPlan: StudyPlanSettings;
}

/**
 * 默认设置配置
 * 插件首次安装时使用的默认值
 */
const DEFAULT_SETTINGS: TranslatorPluginSettings = {
	modelType: 'deepseek',
	deepseekApiKey: '',
	localModelUrl: 'http://10.0.23.117:8180',  // 本地OpenAI兼容服务地址
	localModelName: 'qwen:14b',  // Qwen14模型名
	localApiKey: '',  // 本地模型API密钥（可选）
	sourceLanguage: 'auto',
	targetLanguage: 'Chinese',
	autoTranslate: true,  // 默认启用自动翻译
	showShortcut: true,
	showTranslatorPanel: false,  // 默认不显示翻译面板
	studyPlan: { ...DEFAULT_STUDY_PLAN_SETTINGS },
}

/** 翻译面板视图类型标识 */
export const TRANSLATOR_VIEW_TYPE = "translator-view";
/** 日程视图类型标识 */
export const SCHEDULE_VIEW_TYPE = "xxt-schedule-view";

/**
 * xxt magic 翻译插件主类
 * 
 * 功能特性：
 * - 智能文本选择检测
 * - 自动语言识别和翻译
 * - 美观的翻译气泡界面
 * - 支持中英文互译
 * - 可配置的自动翻译模式
 */
export default class TranslatorPlugin extends Plugin {
	/** 插件设置 */
	settings: TranslatorPluginSettings;
	/** 统一翻译器实例 */
	translator: UnifiedTranslator;
	/** 当前显示的翻译气泡 */
	currentBubble: TranslationBubble | null = null;
	/** 当前显示的加载指示器 */
	currentLoader: LoadingIndicator | null = null;
	/** 文本选择延迟定时器 */
	selectionTimeout: NodeJS.Timeout | null = null;
	/** 翻译缓存，避免重复翻译相同内容 */
	translationCache: Map<string, string> = new Map();
	/** 翻译历史记录 */
	translationHistory: Array<{original: string, translated: string, timestamp: number}> = [];
	/** 最后翻译的文本，用于防止重复翻译 */
	lastTranslatedText: string = '';
	/** 最后翻译的时间戳 */
	lastTranslationTime: number = 0;

	/**
	 * 插件加载时的初始化方法
	 * 设置UI组件、命令、事件监听器等
	 */
	async onload() {
		// 加载用户设置
		await this.loadSettings();
		// 初始化统一翻译器实例
		this.translator = new UnifiedTranslator();
		this.translator.setMode(this.settings.modelType);
		this.translator.setDeepSeekConfig(this.settings.deepseekApiKey);
		this.translator.setLocalConfig(this.settings.localModelUrl, this.settings.localModelName, this.settings.localApiKey);
		

		// 注册翻译面板视图
		this.registerView(
			TRANSLATOR_VIEW_TYPE,
			(leaf) => new TranslatorView(leaf, this)
		);

		// 注册日程视图
		this.registerView(
			SCHEDULE_VIEW_TYPE,
			(leaf) => new StudyPlanView(leaf, this)
		);

		// 添加左侧工具栏图标
		const ribbonIconEl = this.addRibbonIcon('languages', 'xxt magic', (_evt: MouseEvent) => {
			this.translateSelectedText();
		});
		ribbonIconEl.addClass('translator-ribbon-icon');

		// 添加状态栏项目，显示当前翻译模式
		const statusBarItemEl = this.addStatusBarItem();
		this.updateStatusBar(statusBarItemEl);
		
		// 为状态栏添加点击事件，用于切换自动翻译模式
		statusBarItemEl.addEventListener('click', () => {
			this.settings.autoTranslate = !this.settings.autoTranslate;
			this.saveSettings();
			this.updateStatusBar(statusBarItemEl);
			new Notice(`Auto translate ${this.settings.autoTranslate ? 'enabled' : 'disabled'}`);
		});

		// Add translation command
		this.addCommand({
			id: 'translate-selected-text',
			name: 'Translate selected text',
			callback: () => {
				this.translateSelectedText();
			}
		});
		// Add editor command for translation
		this.addCommand({
			id: 'translate-editor-selection',
			name: 'Translate editor selection',
			editorCallback: (editor: Editor, _view: MarkdownView) => {
				const selectedText = editor.getSelection();
				if (selectedText) {
					this.performTranslationWithLanguageDetection(selectedText, this.getMousePosition());
				} else {
					new Notice('Please select text to translate');
				}
			}
		});

		// Add command to switch translation direction
		this.addCommand({
			id: 'switch-translation-direction',
			name: 'Switch translation direction (中↔英)',
			callback: () => {
				this.switchTranslationDirection();
			}
		});

		// 添加快捷键翻译命令
		this.addCommand({
			id: 'quick-translate',
			name: 'Quick translate (Ctrl+T)',
			hotkeys: [{ modifiers: ['Ctrl'], key: 't' }],
			callback: () => {
				this.translateSelectedText();
			}
		});

		// 添加翻译历史查看命令
		this.addCommand({
			id: 'show-translation-history',
			name: 'Show translation history',
			callback: () => {
				this.showTranslationHistory();
			}
		});

		// 添加打开翻译面板命令
		this.addCommand({
			id: 'open-translator-panel',
			name: 'Open translator panel',
			callback: () => {
				this.activateView();
			}
		});

		// 打开学习计划视图
		this.addCommand({
			id: 'open-study-plan-view',
			name: 'Open xxt Schedule',
			callback: () => {
				this.activateStudyPlanView();
			}
		});

		// 导出学习计划为 ICS
		this.addCommand({
			id: 'export-study-plan-ics',
			name: 'Export study plan to ICS',
			callback: () => {
				this.exportStudyPlanToICS();
			}
		});


		// 添加本地模型测试命令
		this.addCommand({
			id: 'test-local-model',
			name: 'Test Local Qwen Model Connection',
			callback: async () => {
				try {
					new Notice('正在测试本地模型连接...');
					const result = await this.translator.testConnection();
					console.log('Local model test result:', result);
					
					if (result.success) {
						new Notice(`✅ ${result.message}`);
					} else {
						new Notice(`❌ ${result.message}`);
					}
					
					// 显示当前配置
					console.log('Current settings:', {
						modelType: this.settings.modelType,
						localModelUrl: this.settings.localModelUrl,
						localModelName: this.settings.localModelName
					});
					
				} catch (error) {
					console.error('Local model test failed:', error);
					new Notice(`❌ 测试失败: ${error.message}`);
				}
			}
		});

		// 添加获取本地模型列表命令
		this.addCommand({
			id: 'list-local-models',
			name: 'List Available Local Models',
			callback: async () => {
				try {
					new Notice('正在获取本地模型列表...');
					const models = await this.translator.getAvailableLocalModels();
					console.log('Available local models:', models);
					
					if (models.length > 0) {
						new Notice(`可用模型 (${models.length}个): ${models.join(', ')}`);
					} else {
						new Notice('未找到可用模型，请检查Ollama服务');
					}
				} catch (error) {
					console.error('Failed to get local models:', error);
					new Notice(`❌ 获取模型列表失败: ${error.message}`);
				}
			}
		});

		// 添加代码分析命令
		this.addCommand({
			id: 'analyze-selected-code',
			name: 'Analyze Selected Code (Qwen with Thinking)',
			hotkeys: [{ modifiers: ['Ctrl', 'Shift'], key: 'a' }],
			editorCallback: (editor: Editor, _view: MarkdownView) => {
				const selectedText = editor.getSelection();
				if (selectedText) {
					this.analyzeCode(selectedText);
				} else {
					new Notice('请选择要分析的代码');
				}
			}
		});

		// 添加代码优化命令
		this.addCommand({
			id: 'optimize-selected-code',
			name: 'Optimize Selected Code (Remove Redundant)',
			hotkeys: [{ modifiers: ['Ctrl', 'Shift'], key: 'o' }],
			editorCallback: (editor: Editor, _view: MarkdownView) => {
				const selectedText = editor.getSelection();
				if (selectedText) {
					this.analyzeCode(selectedText, '删除多余代码并优化');
				} else {
					new Notice('请选择要优化的代码');
				}
			}
		});

		// Setup text selection listeners
		this.setupSelectionListeners();

		// Add settings tab
		this.addSettingTab(new TranslatorSettingTab(this.app, this));
		this.addSettingTab(new StudyPlanSettingsTab(this.app, this));

		// 根据设置自动打开翻译面板
		if (this.settings.showTranslatorPanel) {
			this.activateView();
		}

	}

	onunload() {
		this.closeBubble();
		this.hideLoader();
		if (this.selectionTimeout) {
			clearTimeout(this.selectionTimeout);
		}
		const studyPlanLeaves = this.app.workspace.getLeavesOfType(SCHEDULE_VIEW_TYPE);
		studyPlanLeaves.forEach(leaf => leaf.detach());
	}

	async loadSettings() {
		const loaded = await this.loadData();
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded);
		this.settings.studyPlan = Object.assign({}, DEFAULT_STUDY_PLAN_SETTINGS, loaded?.studyPlan);
	}

	async saveSettings() {
		await this.saveData(this.settings);
		
		// 更新统一翻译器配置
		this.translator.setMode(this.settings.modelType);
		this.translator.setDeepSeekConfig(this.settings.deepseekApiKey);
		this.translator.setLocalConfig(this.settings.localModelUrl, this.settings.localModelName, this.settings.localApiKey);
		
	}

	setupSelectionListeners(): void {
		// 监听鼠标抬起事件（文本选择完成）
		this.registerDomEvent(document, 'mouseup', (evt: MouseEvent) => {
			// 清除之前的定时器
			if (this.selectionTimeout) {
				clearTimeout(this.selectionTimeout);
			}
			
			// 延迟200ms执行，确保选择完成且避免频繁触发
			this.selectionTimeout = setTimeout(() => {
				this.handleTextSelection(evt);
			}, 200);
		});

		// 监听键盘事件（键盘选择文本）
		this.registerDomEvent(document, 'keyup', (evt: KeyboardEvent) => {
			// 只处理可能改变选择的按键
			if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(evt.key)) {
				if (this.selectionTimeout) {
					clearTimeout(this.selectionTimeout);
				}
				
				this.selectionTimeout = setTimeout(() => {
					this.handleTextSelection(evt);
				}, 300);
			}
		});

		// 监听双击事件（快速翻译）
		this.registerDomEvent(document, 'dblclick', (evt: MouseEvent) => {
			if (this.selectionTimeout) {
				clearTimeout(this.selectionTimeout);
			}
			
			// 双击立即翻译，但仍要检查防抖
			setTimeout(() => {
				this.handleTextSelection(evt);
			}, 50);
		});

		// 监听选择变化事件，清除防抖记录
		this.registerDomEvent(document, 'selectionchange', () => {
			const selection = window.getSelection();
			if (!selection || selection.toString().trim() === '') {
				// 选择被清除时，重置防抖记录
				this.lastTranslatedText = '';
				this.lastTranslationTime = 0;
			}
		});
	}

	/**
	 * 处理文本选择事件
	 * 当用户选择文本时触发，根据设置决定是否自动翻译
	 * 
	 * @param evt 鼠标或键盘事件
	 */
	handleTextSelection(evt: MouseEvent | KeyboardEvent): void {
		console.log('handleTextSelection called');
		
		// 获取当前文本选择
		const selection = window.getSelection();
		if (!selection || selection.rangeCount === 0) {
			console.log('No selection found');
			return;
		}

		const selectedText = selection.toString().trim();
		console.log('Selected text:', selectedText);
		
		// 验证选中文本的有效性
		if (!selectedText || selectedText.length < 1) {
			console.log('Text too short');
			return;
		}
		
		// 限制文本长度，避免API调用过大
		if (selectedText.length > 500) {
			new Notice('Selected text is too long for translation (max 500 characters)');
			return;
		}

		// 防抖检查：如果是相同文本且在短时间内，跳过翻译
		const currentTime = Date.now();
		const timeDiff = currentTime - this.lastTranslationTime;
		
		if (selectedText === this.lastTranslatedText && timeDiff < 2000) {
			console.log('Same text selected within 2 seconds, skipping translation');
			// 如果有缓存的翻译结果，直接显示
			const cacheKey = `${selectedText}_${this.settings.sourceLanguage}_${this.settings.targetLanguage}`;
			if (this.translationCache.has(cacheKey)) {
				const cachedTranslation = this.translationCache.get(cacheKey)!;
				const range = selection.getRangeAt(0);
				const rect = range.getBoundingClientRect();
				const position = {
					x: rect.left + (rect.width / 2),
					y: rect.top - 10
				};
				this.showTranslationBubble(selectedText, cachedTranslation, position);
			}
			return;
		}

		// 获取选择范围，用于定位翻译气泡
		const range = selection.getRangeAt(0);
		console.log('Selection range found');

		// 检查是否启用自动翻译
		console.log('Auto translate enabled:', this.settings.autoTranslate);
		if (this.settings.autoTranslate) {
			// 检查缓存，避免重复API调用
			const cacheKey = `${selectedText}_${this.settings.sourceLanguage}_${this.settings.targetLanguage}`;
			if (this.translationCache.has(cacheKey)) {
				console.log('Using cached translation');
				const cachedTranslation = this.translationCache.get(cacheKey)!;
				const rect = range.getBoundingClientRect();
				const position = {
					x: rect.left + (rect.width / 2),
					y: rect.top - 10
				};
				this.showTranslationBubble(selectedText, cachedTranslation, position);
				
				// 更新防抖记录
				this.lastTranslatedText = selectedText;
				this.lastTranslationTime = currentTime;
				return;
			}

			// 计算翻译气泡显示位置
			const rect = range.getBoundingClientRect();
			const position = {
				x: rect.left + (rect.width / 2),
				y: rect.top - 10
			};
			console.log('Starting translation for:', selectedText);
			
			// 更新防抖记录
			this.lastTranslatedText = selectedText;
			this.lastTranslationTime = currentTime;
			
			this.performTranslationWithLanguageDetection(selectedText, position);
		} else {
			console.log('Auto translate is disabled');
		}
	}

	translateSelectedText(): void {
		const selection = window.getSelection();
		if (!selection || selection.rangeCount === 0) {
			new Notice('Please select text to translate');
			return;
		}

		const selectedText = selection.toString().trim();
		if (!selectedText) {
			new Notice('Please select text to translate');
			return;
		}

		const rect = selection.getRangeAt(0).getBoundingClientRect();
		const position = {
			x: rect.right,
			y: rect.bottom
		};

		this.performTranslation(selectedText, position);
	}

	async performTranslation(text: string, position: { x: number; y: number }): Promise<void> {
		if (!this.translator.isConfigured()) {
			new Notice('Please configure DeepSeek API key in settings');
			return;
		}

		this.closeBubble();
		this.showLoader(position);

		try {
			const request: TranslationRequest = {
				text: text,
				sourceLanguage: this.settings.sourceLanguage,
				targetLanguage: this.settings.targetLanguage
			};

			const result = await this.translator.translate(request);
			
			this.hideLoader();
			this.showTranslationBubble(text, result.translatedText, position);

		} catch (error) {
			this.hideLoader();
			const errorMessage = error instanceof Error ? error.message : 'Translation failed';
			new Notice(`Translation error: ${errorMessage}`);
		}
	}

	/**
	 * 智能语言检测和翻译
	 * 自动检测文本语言，选择合适的翻译方向，并缓存结果
	 * 
	 * @param text 要翻译的文本
	 * @param position 翻译气泡显示位置
	 */
	async performTranslationWithLanguageDetection(text: string, position: { x: number; y: number }): Promise<void> {
		console.log('performTranslationWithLanguageDetection called with:', text);
		
		// 检查API密钥是否配置
		if (!this.translator.isConfigured()) {
			new Notice('Please configure DeepSeek API key in settings');
			console.log('API key not configured');
			return;
		}

		// 关闭现有气泡，显示加载指示器
		this.closeBubble();
		this.showLoader(position);

		try {
			// 智能检测语言并选择翻译方向
			const detectedLanguage = this.detectLanguage(text);
			let sourceLanguage = this.settings.sourceLanguage;
			let targetLanguage = this.settings.targetLanguage;
			
			// 根据检测结果自动选择翻译方向
			if (detectedLanguage === 'chinese') {
				sourceLanguage = 'Chinese';
				targetLanguage = 'English';
			} else if (detectedLanguage === 'english') {
				sourceLanguage = 'English';
				targetLanguage = 'Chinese';
			}

			// 构建翻译请求
			const request: TranslationRequest = {
				text: text,
				sourceLanguage: sourceLanguage,
				targetLanguage: targetLanguage
			};

			// 调用翻译API
			const result = await this.translator.translate(request);
			
			// 缓存翻译结果
			const cacheKey = `${text}_${sourceLanguage}_${targetLanguage}`;
			this.translationCache.set(cacheKey, result.translatedText);
			
			// 添加到历史记录
			this.translationHistory.unshift({
				original: text,
				translated: result.translatedText,
				timestamp: Date.now()
			});
			
			// 限制历史记录数量
			if (this.translationHistory.length > 100) {
				this.translationHistory = this.translationHistory.slice(0, 100);
			}
			
			// 隐藏加载器，显示翻译结果
			this.hideLoader();
			this.showTranslationBubble(text, result.translatedText, position);
			
			// 更新侧边栏视图
			this.updateTranslatorView();

		} catch (error) {
			this.hideLoader();
			const errorMessage = error instanceof Error ? error.message : 'Translation failed';
			new Notice(`Translation error: ${errorMessage}`);
		}
	}

	/**
	 * 智能语言检测
	 * 支持中文、英文、日文、韩文等多种语言的检测
	 */
	detectLanguage(text: string): string {
		// 移除标点符号和数字，只检测字母字符
		const cleanText = text.replace(/[^\u4e00-\u9fff\u3040-\u309f\u30a0-\u30ff\uac00-\ud7afa-zA-Z]/g, '');
		
		if (cleanText.length === 0) {
			return 'unknown';
		}
		
		// 各语言字符统计
		const chineseCount = (cleanText.match(/[\u4e00-\u9fff]/g) || []).length;
		const englishCount = (cleanText.match(/[a-zA-Z]/g) || []).length;
		const japaneseCount = (cleanText.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || []).length;
		const koreanCount = (cleanText.match(/[\uac00-\ud7af]/g) || []).length;
		
		// 计算各语言占比
		const totalChars = cleanText.length;
		const chineseRatio = chineseCount / totalChars;
		const englishRatio = englishCount / totalChars;
		const japaneseRatio = japaneseCount / totalChars;
		const koreanRatio = koreanCount / totalChars;
		
		// 如果某种语言占比超过30%，认为是该语言
		if (chineseRatio > 0.3) return 'chinese';
		if (englishRatio > 0.3) return 'english';
		if (japaneseRatio > 0.3) return 'japanese';
		if (koreanRatio > 0.3) return 'korean';
		
		// 否则选择占比最高的语言
		const maxRatio = Math.max(chineseRatio, englishRatio, japaneseRatio, koreanRatio);
		
		if (maxRatio === chineseRatio) return 'chinese';
		if (maxRatio === englishRatio) return 'english';
		if (maxRatio === japaneseRatio) return 'japanese';
		if (maxRatio === koreanRatio) return 'korean';
		
		return 'unknown';
	}

	showLoader(position: { x: number; y: number }): void {
		this.hideLoader();
		this.currentLoader = new LoadingIndicator(position);
		this.currentLoader.show();
	}

	hideLoader(): void {
		if (this.currentLoader) {
			this.currentLoader.hide();
			this.currentLoader = null;
		}
	}

	showTranslationBubble(originalText: string, translatedText: string, position: { x: number; y: number }): void {
		this.closeBubble();
		
		this.currentBubble = new TranslationBubble({
			originalText,
			translatedText,
			position,
			onClose: () => {
				this.currentBubble = null;
			},
			onCopy: (text: string) => {
				new Notice('Translation copied to clipboard');
			}
		});
		
		this.currentBubble.show();
	}

	closeBubble(): void {
		if (this.currentBubble) {
			this.currentBubble.close();
			this.currentBubble = null;
		}
	}

	getMousePosition(): { x: number; y: number } {
		return {
			x: window.innerWidth / 2,
			y: window.innerHeight / 2
		};
	}

	updateStatusBar(statusBarEl: HTMLElement): void {
		const autoStatus = this.settings.autoTranslate ? '🔄' : '⏸️';
		const modeText = this.settings.autoTranslate ? 'Auto' : 'Manual';
		const directionText = `${this.getLanguageShort(this.settings.sourceLanguage)}→${this.getLanguageShort(this.settings.targetLanguage)}`;
		statusBarEl.setText(`${autoStatus} xxt magic (${modeText} ${directionText})`);
		statusBarEl.title = `Click to ${this.settings.autoTranslate ? 'disable' : 'enable'} auto translate`;
	}

	getLanguageShort(language: string): string {
		switch (language) {
			case 'Chinese': return '中';
			case 'English': return '英';
			case 'auto': return '自动';
			default: return language.substring(0, 2);
		}
	}

	/**
	 * 切换翻译方向
	 * 在中→英和英→中之间切换
	 */
	switchTranslationDirection(): void {
		if (this.settings.sourceLanguage === 'Chinese' && this.settings.targetLanguage === 'English') {
			// 切换到英→中
			this.settings.sourceLanguage = 'English';
			this.settings.targetLanguage = 'Chinese';
			new Notice('Switched to English → Chinese');
		} else if (this.settings.sourceLanguage === 'English' && this.settings.targetLanguage === 'Chinese') {
			// 切换到中→英
			this.settings.sourceLanguage = 'Chinese';
			this.settings.targetLanguage = 'English';
			new Notice('Switched to Chinese → English');
		} else {
			// 默认设置为中→英
			this.settings.sourceLanguage = 'Chinese';
			this.settings.targetLanguage = 'English';
			new Notice('Set to Chinese → English');
		}
		this.saveSettings();
	}

	/**
	 * 显示翻译历史记录
	 * 在模态框中展示最近的翻译历史
	 */
	showTranslationHistory(): void {
		new TranslationHistoryModal(this.app, this.translationHistory).open();
	}

	/**
	 * 激活翻译面板视图
	 * 在右侧边栏打开翻译面板
	 */
	async activateView() {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const leaves = workspace.getLeavesOfType(TRANSLATOR_VIEW_TYPE);

		if (leaves.length > 0) {
			// 如果已经存在，就激活它
			leaf = leaves[0];
		} else {
			// 否则在右侧边栏创建新的
			leaf = workspace.getRightLeaf(false);
			await leaf?.setViewState({ type: TRANSLATOR_VIEW_TYPE, active: true });
		}

		// 激活面板
		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}

	/**
	 * 更新翻译面板中的历史记录
	 */
	updateTranslatorView() {
		const leaves = this.app.workspace.getLeavesOfType(TRANSLATOR_VIEW_TYPE);
		leaves.forEach(leaf => {
			if (leaf.view instanceof TranslatorView) {
				leaf.view.updateHistory();
			}
		});
	}

	/**
	 * 切换翻译面板的显示/隐藏
	 */
	async toggleTranslatorPanel() {
		const leaves = this.app.workspace.getLeavesOfType(TRANSLATOR_VIEW_TYPE);
		
		if (leaves.length > 0) {
			// 如果面板已打开，则关闭它
			leaves.forEach(leaf => leaf.detach());
			this.settings.showTranslatorPanel = false;
		} else {
			// 如果面板未打开，则打开它
			await this.activateView();
			this.settings.showTranslatorPanel = true;
		}
		
		await this.saveSettings();
	}

	/**
	 * 清空翻译历史记录
	 */
	clearTranslationHistory() {
		this.translationHistory = [];
		this.translationCache.clear();
		this.updateTranslatorView();
		new Notice('Translation history cleared');
	}

	/**
	 * 删除指定的翻译记录
	 */
	deleteTranslationItem(index: number) {
		if (index >= 0 && index < this.translationHistory.length) {
			this.translationHistory.splice(index, 1);
			this.updateTranslatorView();
			new Notice('Translation item deleted');
		}
	}

	/**
	 * 打开学习计划视图
	 */
	async activateStudyPlanView() {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(SCHEDULE_VIEW_TYPE)[0] ?? null;

		if (!leaf) {
			leaf = workspace.getRightLeaf(false);
			await leaf?.setViewState({ type: SCHEDULE_VIEW_TYPE, active: true });
		}

		if (leaf) {
			workspace.revealLeaf(leaf);
		}
	}

	/**
	 * 导出当前文件的学习计划为 ICS
	 */
	async exportStudyPlanToICS() {
		try {
			const studyPlan = await this.getActiveStudyPlan();
			if (!studyPlan) {
				return;
			}
			if (studyPlan.tasks.length === 0) {
				new Notice('未找到符合格式的学习计划（## YYYY-MM-DD + - task）。');
				return;
			}

			const icsContent = generateICS(studyPlan.tasks, this.settings.studyPlan);
			const baseDir = this.settings.studyPlan.icsFolderPath || studyPlan.file.parent?.path || '';
			const folderPath = baseDir ? normalizePath(baseDir) : '';

			if (folderPath) {
				await this.ensureFolderExists(folderPath);
			}

			const targetPath = folderPath ? `${folderPath}/${studyPlan.file.basename}.ics` : `${studyPlan.file.basename}.ics`;
			const existing = this.app.vault.getAbstractFileByPath(targetPath);

			if (existing instanceof TFile) {
				await this.app.vault.modify(existing, icsContent);
			} else {
				await this.app.vault.create(targetPath, icsContent);
			}

			new Notice(`ICS 文件已生成：${targetPath}`);
		} catch (error) {
			console.error('Export study plan failed:', error);
			const message = error instanceof Error ? error.message : '导出失败';
			new Notice(`导出失败：${message}`);
		}
	}

	private async getActiveStudyPlan(): Promise<{ file: TFile; tasks: StudyTask[] } | null> {
		const file = this.app.workspace.getActiveFile();

		if (!file) {
			new Notice('请先打开包含学习计划的 Markdown 文件');
			return null;
		}

		const content = await this.app.vault.read(file);
		const tasks = parseStudyPlanMarkdown(content);
		return { file, tasks };
	}

	private async ensureFolderExists(folderPath: string) {
		if (!folderPath) return;
		try {
			const exists = await this.app.vault.adapter.exists(folderPath);
			if (!exists) {
				await this.app.vault.createFolder(folderPath);
			}
		} catch (error) {
			console.error('Failed to ensure folder exists:', error);
		}
	}

	/**
	 * 验证API密钥有效性
	 */
	async validateApiKey(): Promise<boolean> {
		if (!this.settings.deepseekApiKey) {
			return false;
		}

		try {
			const testRequest: TranslationRequest = {
				text: "Hello",
				sourceLanguage: "English",
				targetLanguage: "Chinese"
			};
			
			await this.translator.translate(testRequest);
			return true;
		} catch (error) {
			console.error('API key validation failed:', error);
			return false;
		}
	}

	/**
	 * 导出翻译历史为Markdown格式
	 */
	exportTranslationHistory() {
		if (this.translationHistory.length === 0) {
			new Notice('No translation history to export');
			return;
		}

		const markdown = this.generateHistoryMarkdown();
		navigator.clipboard.writeText(markdown);
		new Notice('Translation history exported to clipboard');
	}

	/**
	 * 生成翻译历史的Markdown格式
	 */
	private generateHistoryMarkdown(): string {
		const header = `# Translation History\n\nExported on: ${new Date().toLocaleString()}\n\n`;
		
		const content = this.translationHistory.map((item, index) => {
			const time = new Date(item.timestamp).toLocaleString();
			return `## Translation ${index + 1}\n\n**Time:** ${time}\n\n**Original:**\n${item.original}\n\n**Translation:**\n${item.translated}\n\n---\n`;
		}).join('\n');

		return header + content;
	}

	/**
	 * 代码分析功能
	 */
	async analyzeCode(code: string, task: string = '分析并优化这段代码'): Promise<void> {
		try {
			new Notice('正在分析代码...');
			console.log('Starting code analysis with Qwen thinking mode');
			
			const analysisResult = await this.translator.analyzeCode(code, task);
			
			// 将分析结果复制到剪贴板并显示
			navigator.clipboard.writeText(analysisResult);
			new Notice('✅ 代码分析完成！结果已复制到剪贴板');
			console.log('Code Analysis Result:', analysisResult);
			
		} catch (error) {
			console.error('Code analysis failed:', error);
			const errorMessage = error instanceof Error ? error.message : '代码分析失败';
			new Notice(`❌ ${errorMessage}`);
		}
	}

}

/**
 * 翻译面板视图
 * 显示在右侧边栏的翻译工具面板
 */
export class TranslatorView extends ItemView {
	plugin: TranslatorPlugin;

	constructor(leaf: WorkspaceLeaf, plugin: TranslatorPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType() {
		return TRANSLATOR_VIEW_TYPE;
	}

	getDisplayText() {
		return "翻译助手";
	}

	getIcon() {
		return "languages";
	}

	async onOpen() {
		const container = this.containerEl.children[1];
		container.empty();
		container.addClass('translator-view-container');

		// 标题区域
		const headerEl = container.createDiv('translator-view-header');
		headerEl.createEl('h3', { text: 'xxt magic Translator' });
		const headerActions = headerEl.createDiv('translator-view-header-actions');
		const studyPlanBtn = headerActions.createEl('button', { text: '学习计划', cls: 'translator-secondary-btn' });
		studyPlanBtn.addEventListener('click', () => {
			this.plugin.activateStudyPlanView();
		});

		// 快速操作区域
		const actionsEl = container.createDiv('translator-view-actions');
		
		// 翻译模式切换
		const modeToggle = actionsEl.createEl('button', { 
			text: this.plugin.settings.autoTranslate ? '🔄 Auto Mode' : '⏸️ Manual Mode',
			cls: 'translator-mode-toggle'
		});
		modeToggle.addEventListener('click', () => {
			this.plugin.settings.autoTranslate = !this.plugin.settings.autoTranslate;
			this.plugin.saveSettings();
			modeToggle.textContent = this.plugin.settings.autoTranslate ? '🔄 Auto Mode' : '⏸️ Manual Mode';
		});

		// 翻译方向切换
		const directionToggle = actionsEl.createEl('button', { 
			text: `${this.plugin.getLanguageShort(this.plugin.settings.sourceLanguage)}→${this.plugin.getLanguageShort(this.plugin.settings.targetLanguage)}`,
			cls: 'translator-direction-toggle'
		});
		directionToggle.addEventListener('click', () => {
			this.plugin.switchTranslationDirection();
			directionToggle.textContent = `${this.plugin.getLanguageShort(this.plugin.settings.sourceLanguage)}→${this.plugin.getLanguageShort(this.plugin.settings.targetLanguage)}`;
		});


		// 翻译历史区域
		const historyEl = container.createDiv('translator-view-history');
		
		// 历史标题和清空按钮
		const historyHeader = historyEl.createDiv('translator-history-header');
		historyHeader.createEl('h4', { text: 'Recent Translations' });
		
		if (this.plugin.translationHistory.length > 0) {
			const actionsEl = historyHeader.createDiv('translator-history-actions-header');
			
			const exportBtn = actionsEl.createEl('button', { 
				text: '📤',
				cls: 'translator-export-btn'
			});
			exportBtn.title = 'Export history';
			exportBtn.addEventListener('click', () => {
				this.plugin.exportTranslationHistory();
			});
			
			const clearBtn = actionsEl.createEl('button', { 
				text: '🗑️',
				cls: 'translator-clear-btn'
			});
			clearBtn.title = 'Clear all history';
			clearBtn.addEventListener('click', () => {
				this.plugin.clearTranslationHistory();
			});
		}
		
		this.renderHistory(historyEl);
	}

	/**
	 * 渲染翻译历史
	 */
	renderHistory(container: HTMLElement) {
		// 清空现有内容
		const existingList = container.querySelector('.translator-history-list');
		if (existingList) {
			existingList.remove();
		}

		const historyList = container.createDiv('translator-history-list');

		if (this.plugin.translationHistory.length === 0) {
			historyList.createEl('p', { 
				text: 'No translations yet. Select text to start translating!',
				cls: 'translator-empty-state'
			});
			return;
		}

		// 显示最近10条记录
		const recentHistory = this.plugin.translationHistory.slice(0, 10);
		
		recentHistory.forEach((item, index) => {
			const itemEl = historyList.createDiv('translator-history-item');
			
			// 添加点击事件查看详情
			itemEl.addEventListener('click', (e) => {
				// 如果点击的是按钮，不触发详情查看
				if ((e.target as HTMLElement).tagName === 'BUTTON') {
					return;
				}
				new TranslationDetailModal(this.plugin.app, item).open();
			});
			
			// 内容区域
			const contentEl = itemEl.createDiv('translator-history-content');
			
			// 原文
			const originalEl = contentEl.createDiv('translator-history-original');
			originalEl.textContent = item.original.length > 40 ? 
				item.original.substring(0, 40) + '...' : item.original;
			
			// 译文
			const translatedEl = contentEl.createDiv('translator-history-translated');
			translatedEl.textContent = item.translated.length > 40 ? 
				item.translated.substring(0, 40) + '...' : item.translated;
			
			// 时间
			const timeEl = contentEl.createDiv('translator-history-time');
			timeEl.textContent = new Date(item.timestamp).toLocaleTimeString();
			
			// 操作按钮区域
			const actionsEl = itemEl.createDiv('translator-history-actions');
			
			// 复制按钮
			const copyBtn = actionsEl.createEl('button', { 
				text: '📋',
				cls: 'translator-copy-btn'
			});
			copyBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				navigator.clipboard.writeText(item.translated);
				new Notice('Translation copied!');
			});
			
			// 删除按钮
			const deleteBtn = actionsEl.createEl('button', { 
				text: '🗑️',
				cls: 'translator-delete-btn'
			});
			deleteBtn.addEventListener('click', (e) => {
				e.stopPropagation();
				this.plugin.deleteTranslationItem(index);
			});
		});
	}


	/**
	 * 更新历史记录显示
	 */
	updateHistory() {
		const historyContainer = this.containerEl.querySelector('.translator-view-history');
		if (historyContainer) {
			this.renderHistory(historyContainer as HTMLElement);
		}
		
	}

	async onClose() {
		// 清理工作
	}
}

/**
 * 翻译详情模态框
 * 显示单条翻译记录的完整内容
 */
class TranslationDetailModal extends Modal {
	private item: {original: string, translated: string, timestamp: number};

	constructor(app: App, item: {original: string, translated: string, timestamp: number}) {
		super(app);
		this.item = item;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('translation-detail-modal');
		
		// 标题
		const headerEl = contentEl.createDiv('translation-detail-header');
		headerEl.createEl('h2', { text: 'Translation Details' });
		
		// 时间信息
		const timeEl = headerEl.createDiv('translation-detail-time');
		timeEl.textContent = `Translated at: ${new Date(this.item.timestamp).toLocaleString()}`;
		
		// 原文区域
		const originalSection = contentEl.createDiv('translation-detail-section');
		originalSection.createEl('h3', { text: 'Original Text' });
		const originalContent = originalSection.createDiv('translation-detail-content original');
		originalContent.textContent = this.item.original;
		
		// 译文区域
		const translatedSection = contentEl.createDiv('translation-detail-section');
		translatedSection.createEl('h3', { text: 'Translation' });
		const translatedContent = translatedSection.createDiv('translation-detail-content translated');
		translatedContent.textContent = this.item.translated;
		
		// 操作按钮
		const actionsEl = contentEl.createDiv('translation-detail-actions');
		
		// 复制原文按钮
		const copyOriginalBtn = actionsEl.createEl('button', { 
			text: '📄 Copy Original',
			cls: 'translation-detail-btn'
		});
		copyOriginalBtn.addEventListener('click', () => {
			navigator.clipboard.writeText(this.item.original);
			new Notice('Original text copied!');
		});
		
		// 复制译文按钮
		const copyTranslatedBtn = actionsEl.createEl('button', { 
			text: '📋 Copy Translation',
			cls: 'translation-detail-btn primary'
		});
		copyTranslatedBtn.addEventListener('click', () => {
			navigator.clipboard.writeText(this.item.translated);
			new Notice('Translation copied!');
		});
		
		// 复制全部按钮
		const copyAllBtn = actionsEl.createEl('button', { 
			text: '📑 Copy Both',
			cls: 'translation-detail-btn'
		});
		copyAllBtn.addEventListener('click', () => {
			const fullText = `Original: ${this.item.original}\n\nTranslation: ${this.item.translated}`;
			navigator.clipboard.writeText(fullText);
			new Notice('Both texts copied!');
		});
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

/**
 * 翻译历史模态框
 * 显示最近的翻译记录，支持搜索和复制
 */
class TranslationHistoryModal extends Modal {
	private history: Array<{original: string, translated: string, timestamp: number}>;

	constructor(app: App, history: Array<{original: string, translated: string, timestamp: number}>) {
		super(app);
		this.history = history;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.empty();
		
		// 标题
		contentEl.createEl('h2', { text: 'Translation History' });
		
		if (this.history.length === 0) {
			contentEl.createEl('p', { text: 'No translation history yet.' });
			return;
		}

		// 历史记录列表
		const historyContainer = contentEl.createDiv('translation-history-container');
		
		this.history.forEach((item, index) => {
			const itemEl = historyContainer.createDiv('translation-history-item');
			
			// 时间戳
			const timeEl = itemEl.createDiv('translation-history-time');
			timeEl.textContent = new Date(item.timestamp).toLocaleString();
			
			// 原文
			const originalEl = itemEl.createDiv('translation-history-original');
			originalEl.textContent = `Original: ${item.original}`;
			
			// 译文
			const translatedEl = itemEl.createDiv('translation-history-translated');
			translatedEl.textContent = `Translation: ${item.translated}`;
			
			// 复制按钮
			const copyBtn = itemEl.createEl('button', { text: 'Copy Translation' });
			copyBtn.addEventListener('click', () => {
				navigator.clipboard.writeText(item.translated);
				new Notice('Translation copied to clipboard');
			});
		});
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class TranslatorSettingTab extends PluginSettingTab {
	plugin: TranslatorPlugin;

	constructor(app: App, plugin: TranslatorPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const {containerEl} = this;

		containerEl.empty();

		containerEl.createEl('h2', {text: 'xxt magic Settings'});

		// 模型选择和状态显示
		const currentMode = this.plugin.settings.modelType;
		const modeStatus = currentMode === 'deepseek' ? '🌐 DeepSeek API' : '💻 Local Qwen';
		
		new Setting(containerEl)
			.setName('Current Model Type')
			.setDesc(`Currently using: ${modeStatus}`)
			.addDropdown(dropdown => dropdown
				.addOption('deepseek', '🌐 DeepSeek API')
				.addOption('local-qwen', '💻 Local Qwen Model')
				.setValue(this.plugin.settings.modelType)
				.onChange(async (value: 'deepseek' | 'local-qwen') => {
					this.plugin.settings.modelType = value;
					this.plugin.translator.setMode(value);
					await this.plugin.saveSettings();
					new Notice(`已切换到: ${value === 'deepseek' ? 'DeepSeek API' : 'Local Qwen Model'}`);
					// 刷新设置页面以显示相关配置
					this.display();
				}));

		// DeepSeek API 设置（始终显示，作为备用）
		const deepseekHeader = containerEl.createEl('h3', { text: 'DeepSeek API Settings' });
		if (currentMode !== 'deepseek') {
			deepseekHeader.style.opacity = '0.6';
			containerEl.createEl('p', { 
				text: 'ℹ️ 当前使用本地模型，但DeepSeek API作为备用选项仍可配置',
				cls: 'setting-item-description'
			});
		}
		new Setting(containerEl)
			.setName('DeepSeek API Key')
			.setDesc('Enter your DeepSeek API key')
			.addText(text => text
				.setPlaceholder('sk-...')
				.setValue(this.plugin.settings.deepseekApiKey)
				.onChange(async (value) => {
					this.plugin.settings.deepseekApiKey = value;
					this.plugin.translator.setDeepSeekConfig(value);
					await this.plugin.saveSettings();
				}))
			.addButton(button => button
				.setButtonText('Validate')
				.setTooltip('Test API key')
				.onClick(async () => {
					button.setButtonText('Testing...');
					button.setDisabled(true);
					
					const isValid = await this.plugin.validateApiKey();
					
					if (isValid) {
						new Notice('✅ API key is valid');
						button.setButtonText('✅ Valid');
					} else {
						new Notice('❌ API key is invalid');
						button.setButtonText('❌ Invalid');
					}
					
					setTimeout(() => {
						button.setButtonText('Validate');
						button.setDisabled(false);
					}, 3000);
				}));

		// 本地模型设置
		if (this.plugin.settings.modelType === 'local-qwen') {
			containerEl.createEl('h3', { text: 'Local Qwen Model Settings' });
			
			new Setting(containerEl)
				.setName('Local Model URL')
				.setDesc('Ollama server URL (e.g., http://localhost:11434)')
				.addText(text => text
					.setPlaceholder('http://localhost:11434')
					.setValue(this.plugin.settings.localModelUrl)
					.onChange(async (value) => {
						this.plugin.settings.localModelUrl = value;
						this.plugin.translator.setLocalConfig(value, this.plugin.settings.localModelName, this.plugin.settings.localApiKey);
						await this.plugin.saveSettings();
					}));

			new Setting(containerEl)
				.setName('Local Model Name')
				.setDesc('Model name in Ollama (e.g., qwen:14b, qwen:7b, qwen2:7b)')
				.addText(text => text
					.setPlaceholder('qwen:14b')
					.setValue(this.plugin.settings.localModelName)
					.onChange(async (value) => {
						this.plugin.settings.localModelName = value;
						this.plugin.translator.setLocalConfig(this.plugin.settings.localModelUrl, value, this.plugin.settings.localApiKey);
						await this.plugin.saveSettings();
					}));

			new Setting(containerEl)
				.setName('Local API Key (Optional)')
				.setDesc('API key for local model service (leave empty if not required)')
				.addText(text => text
					.setPlaceholder('Optional API key...')
					.setValue(this.plugin.settings.localApiKey)
					.onChange(async (value) => {
						this.plugin.settings.localApiKey = value;
						this.plugin.translator.setLocalConfig(this.plugin.settings.localModelUrl, this.plugin.settings.localModelName, value);
						await this.plugin.saveSettings();
					}));

			new Setting(containerEl)
				.setName('Test Local Model')
				.setDesc('Test connection to your local Qwen model')
				.addButton(button => button
					.setButtonText('Test Connection')
					.setTooltip('Test local model connection')
					.onClick(async () => {
						button.setButtonText('Testing...');
						button.setDisabled(true);
						
						try {
							const result = await this.plugin.translator.testConnection();
							if (result.success) {
								new Notice('✅ ' + result.message);
								button.setButtonText('✅ Connected');
							} else {
								new Notice('❌ ' + result.message);
								button.setButtonText('❌ Failed');
							}
						} catch (error) {
							new Notice('❌ 连接测试失败: ' + error.message);
							button.setButtonText('❌ Error');
						}
						
						setTimeout(() => {
							button.setButtonText('Test Connection');
							button.setDisabled(false);
						}, 3000);
					}));

			// 显示可用模型列表
			new Setting(containerEl)
				.setName('Available Models')
				.setDesc('List of models available in your Ollama installation')
				.addButton(button => button
					.setButtonText('Refresh Models')
					.onClick(async () => {
						button.setButtonText('Loading...');
						try {
							const models = await this.plugin.translator.getAvailableLocalModels();
							if (models.length > 0) {
								new Notice(`可用模型: ${models.join(', ')}`);
								console.log('可用的本地模型:', models);
							} else {
								new Notice('未找到可用模型，请检查Ollama服务');
							}
						} catch (error) {
							new Notice('获取模型列表失败: ' + error.message);
							console.error('获取模型列表错误:', error);
						}
						button.setButtonText('Refresh Models');
					}));

			// 常用模型快速设置
			containerEl.createEl('h4', { text: 'Quick Model Setup' });
			containerEl.createEl('p', { 
				text: '常用模型配置（点击即可应用）：',
				cls: 'setting-item-description'
			});

			const quickModels = [
				{ name: 'qwen:14b', desc: 'Qwen 14B - 推荐中文使用' },
				{ name: 'qwen:7b', desc: 'Qwen 7B - 较小模型，速度快' },
				{ name: 'qwen2:7b', desc: 'Qwen2 7B - 新版本' },
				{ name: 'qwen:32b', desc: 'Qwen 32B - 最大模型，效果最好' }
			];

			quickModels.forEach(model => {
				new Setting(containerEl)
					.setName(model.name)
					.setDesc(model.desc)
					.addButton(button => button
						.setButtonText('使用此模型')
						.onClick(async () => {
							this.plugin.settings.localModelName = model.name;
							this.plugin.translator.setLocalConfig(this.plugin.settings.localModelUrl, model.name, this.plugin.settings.localApiKey);
							await this.plugin.saveSettings();
							new Notice(`已切换到模型: ${model.name}`);
							// 刷新设置页面
							this.display();
						}));
			});
		}

		// 通用设置分组
		containerEl.createEl('h3', { text: 'General Settings' });

		new Setting(containerEl)
			.setName('Source Language')
			.setDesc('Source language for translation')
			.addDropdown(dropdown => dropdown
				.addOption('auto', 'Auto Detect (自动检测)')
				.addOption('Chinese', 'Chinese (中文)')
				.addOption('English', 'English (英文)')
				.setValue(this.plugin.settings.sourceLanguage)
				.onChange(async (value) => {
					this.plugin.settings.sourceLanguage = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Target Language')
			.setDesc('Target language for translation')
			.addDropdown(dropdown => dropdown
				.addOption('Chinese', 'Chinese (中文)')
				.addOption('English', 'English (英文)')
				.setValue(this.plugin.settings.targetLanguage)
				.onChange(async (value) => {
					this.plugin.settings.targetLanguage = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Auto Translate')
			.setDesc('Automatically translate when text is selected')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.autoTranslate)
				.onChange(async (value) => {
					this.plugin.settings.autoTranslate = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Show Shortcut')
			.setDesc('Show translation shortcut in ribbon')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.showShortcut)
				.onChange(async (value) => {
					this.plugin.settings.showShortcut = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('Show Translator Panel')
			.setDesc('Show translator panel in right sidebar')
			.addToggle(toggle => toggle
				.setValue(this.plugin.settings.showTranslatorPanel)
				.onChange(async (value) => {
					this.plugin.settings.showTranslatorPanel = value;
					await this.plugin.saveSettings();
					
					// 根据设置立即显示或隐藏面板
					if (value) {
						await this.plugin.activateView();
					} else {
						const leaves = this.plugin.app.workspace.getLeavesOfType(TRANSLATOR_VIEW_TYPE);
						leaves.forEach(leaf => leaf.detach());
					}
				}));

		// 添加快速切换按钮
		new Setting(containerEl)
			.setName('Quick Language Switch')
			.setDesc('Quickly switch between Chinese ↔ English translation')
			.addButton(button => button
				.setButtonText('Switch to 中→英')
				.onClick(async () => {
					if (this.plugin.settings.sourceLanguage === 'Chinese' && this.plugin.settings.targetLanguage === 'English') {
						// 切换到英→中
						this.plugin.settings.sourceLanguage = 'English';
						this.plugin.settings.targetLanguage = 'Chinese';
						button.setButtonText('Switch to 中→英');
					} else {
						// 切换到中→英
						this.plugin.settings.sourceLanguage = 'Chinese';
						this.plugin.settings.targetLanguage = 'English';
						button.setButtonText('Switch to 英→中');
					}
					await this.plugin.saveSettings();
					// 刷新设置页面
					this.display();
				}));


	}
}
