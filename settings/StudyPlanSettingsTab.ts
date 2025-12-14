import { App, Notice, PluginSettingTab, Setting, FuzzySuggestModal, TFolder } from 'obsidian';
import type TranslatorPlugin from '../main';
import { DEFAULT_STUDY_PLAN_SETTINGS } from '../studyplan-types';

export class StudyPlanSettingsTab extends PluginSettingTab {
	plugin: TranslatorPlugin;

	constructor(app: App, plugin: TranslatorPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.createEl('h2', { text: 'Study Plan Calendar 设置' });

		new Setting(containerEl)
			.setName('事件开始时间')
			.setDesc('ICS 事件默认开始时间（HHmm 或 HHmmss，例如 0900 或 090000）')
			.addText((text) =>
				text
					.setPlaceholder(DEFAULT_STUDY_PLAN_SETTINGS.eventStartTime)
					.setValue(this.plugin.settings.studyPlan.eventStartTime)
					.onChange(async (value) => {
						this.plugin.settings.studyPlan.eventStartTime = value || DEFAULT_STUDY_PLAN_SETTINGS.eventStartTime;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName('提前提醒（分钟）')
			.setDesc('在 ICS 中添加提醒，0 表示不生成 VALARM')
			.addSlider((slider) =>
				slider
					.setLimits(0, 120, 5)
					.setValue(this.plugin.settings.studyPlan.defaultReminderMinutes)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.studyPlan.defaultReminderMinutes = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName('默认持续时间（分钟）')
			.setDesc('单个时间的任务默认持续时长，用于 ICS 导出和时间线展示')
			.addSlider((slider) =>
				slider
					.setLimits(15, 240, 15)
					.setValue(this.plugin.settings.studyPlan.defaultDurationMinutes)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.studyPlan.defaultDurationMinutes = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName('每日笔记目录')
			.setDesc('相对 Vault 的路径，例如 2025 或 2025/12；留空则扫描整个 Vault')
			.addText((text) =>
				text
					.setPlaceholder('2025')
					.setValue(this.plugin.settings.studyPlan.dailyNotesDir)
					.onChange(async (value) => {
						this.plugin.settings.studyPlan.dailyNotesDir = value.trim();
						await this.plugin.saveSettings();
					})
			)
			.addButton((btn) =>
				btn.setButtonText('选择目录')
					.setTooltip('从 Vault 中选择文件夹')
					.onClick(async () => {
						const chosen = await new FolderSuggestModal(this.app).openAndGetFolder();
						if (chosen) {
							this.plugin.settings.studyPlan.dailyNotesDir = chosen.path;
							await this.plugin.saveSettings();
							this.display();
						}
					})
			);

		new Setting(containerEl)
			.setName('分类标题')
			.setDesc('要解析的二级标题，逗号分隔，如 Work,Self')
			.addText((text) =>
				text
					.setPlaceholder('Work,Self')
					.setValue(this.plugin.settings.studyPlan.categories.join(','))
					.onChange(async (value) => {
						this.plugin.settings.studyPlan.categories = value.split(',').map(v => v.trim()).filter(Boolean);
						if (this.plugin.settings.studyPlan.categories.length === 0) {
							this.plugin.settings.studyPlan.categories = ['Work', 'Self'];
						}
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName('导出文件夹')
			.setDesc('ICS 文件保存位置，相对 Vault 路径；留空则与源文件同级')
			.addText((text) =>
				text
					.setPlaceholder('StudyPlans')
					.setValue(this.plugin.settings.studyPlan.icsFolderPath)
					.onChange(async (value) => {
						this.plugin.settings.studyPlan.icsFolderPath = value.trim();
						await this.plugin.saveSettings();
					})
			)
			.addButton((button) =>
				button
					.setButtonText('重置')
					.onClick(async () => {
						this.plugin.settings.studyPlan = { ...DEFAULT_STUDY_PLAN_SETTINGS };
						await this.plugin.saveSettings();
						new Notice('已重置 Study Plan 设置');
						this.display();
					})
			);
	}
}

class FolderSuggestModal extends FuzzySuggestModal<TFolder> {
	async openAndGetFolder(): Promise<TFolder | null> {
		return new Promise((resolve) => {
			this.onClose = () => {
				resolve(null);
			};
			this.open();
			this.setPlaceholder('选择一个文件夹');
			this.setInstructions([
				{ command: 'Enter', purpose: '选择文件夹' },
				{ command: 'Esc', purpose: '取消' }
			]);
			// override selection
			const orig = this.onChooseItem;
			this.onChooseItem = (item) => {
				resolve(item);
				super.onClose();
			};
		});
	}

	getItems(): TFolder[] {
		return this.app.vault.getAllLoadedFiles().filter((f): f is TFolder => f instanceof TFolder);
	}

	getItemText(item: TFolder): string {
		return item.path;
	}

	onChooseItem(item: TFolder): void {
		// resolved in openAndGetFolder
	}
}
