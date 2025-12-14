import { ItemView, Notice, WorkspaceLeaf, TFile, MarkdownView } from 'obsidian';
import { parseStudyPlanMarkdown } from '../parser/markdownParser';
import { StudyTask } from '../studyplan-types';
import type TranslatorPlugin from '../main';
import { parseDailyNote } from '../parser/dailyNoteParser';

export const STUDY_PLAN_VIEW_TYPE = 'xxt-schedule-view';

interface TimedTask {
	time: string;
	label: string;
	isRange: boolean;
	sortKey: number;
	durationMinutes?: number;
	statusSymbol?: string;
	category?: string;
	filePath?: string;
	line?: number;
}

export class StudyPlanView extends ItemView {
	private tasks: StudyTask[] = [];
	private currentMonth: Date = new Date();
	private selectedDate: string | null = null;
	private isCalendarView = true;
	private plugin: TranslatorPlugin;
	private isLoading = false;

	constructor(leaf: WorkspaceLeaf, plugin: TranslatorPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return STUDY_PLAN_VIEW_TYPE;
	}

	getDisplayText(): string {
		return 'xxt 日程';
	}

	getIcon(): string {
		return 'calendar';
	}

	async onOpen() {
		await this.render();
	}

	async onClose() {
		// no-op
	}

	private async render() {
		if (this.isLoading) return;
		this.isLoading = true;

		const container = this.containerEl.children[1];
		container.empty();
		container.addClass('study-plan-view');
		container.createEl('h2', { text: 'xxt 日程' });

		const toolbar = container.createDiv('study-plan-toolbar');
		this.renderToolbar(toolbar);

		try {
			await this.loadTasksForCurrentMonth();

			const contentEl = container.createDiv('study-plan-content');
			if (this.isCalendarView) {
				this.renderCalendar(contentEl);
			} else {
				this.renderList(contentEl);
			}
		} catch (error) {
			new Notice('读取学习计划失败');
			console.error('Failed to render study plan:', error);
		} finally {
			this.isLoading = false;
		}
	}

	private renderToolbar(container: HTMLElement) {
		const toggleBtn = container.createEl('button', { text: this.isCalendarView ? '切换到列表' : '切换到日历', cls: 'study-plan-btn' });
		toggleBtn.addEventListener('click', () => {
			this.isCalendarView = !this.isCalendarView;
			this.render();
		});

		const prevBtn = container.createEl('button', { text: '← 上一月', cls: 'study-plan-btn' });
		prevBtn.addEventListener('click', () => {
			this.currentMonth = new Date(this.currentMonth.getFullYear(), this.currentMonth.getMonth() - 1, 1);
			this.render();
		});

		const jumpTodayBtn = container.createEl('button', { text: '跳转今天', cls: 'study-plan-btn' });
		jumpTodayBtn.addEventListener('click', () => {
			const today = new Date();
			this.currentMonth = new Date(today.getFullYear(), today.getMonth(), 1);
			this.selectedDate = this.formatDate(today.getFullYear(), today.getMonth(), today.getDate());
			this.render();
		});

		const monthBtn = container.createEl('button', { text: '本月', cls: 'study-plan-btn' });
		monthBtn.addEventListener('click', () => {
			const today = new Date();
			this.currentMonth = new Date(today.getFullYear(), today.getMonth(), 1);
			this.render();
		});

		const nextBtn = container.createEl('button', { text: '下一月 →', cls: 'study-plan-btn' });
		nextBtn.addEventListener('click', () => {
			this.currentMonth = new Date(this.currentMonth.getFullYear(), this.currentMonth.getMonth() + 1, 1);
			this.render();
		});

		const dateInput = container.createEl('input', { type: 'date' });
		dateInput.className = 'study-plan-date-input';
		dateInput.value = this.selectedDate || this.formatDate(this.currentMonth.getFullYear(), this.currentMonth.getMonth(), 1);
		dateInput.addEventListener('change', () => {
			if (!dateInput.value) return;
			const picked = new Date(dateInput.value);
			if (Number.isNaN(picked.getTime())) return;
			this.currentMonth = new Date(picked.getFullYear(), picked.getMonth(), 1);
			this.selectedDate = this.formatDate(picked.getFullYear(), picked.getMonth(), picked.getDate());
			this.render();
		});

		const exportBtn = container.createEl('button', { text: '导出 ICS', cls: 'study-plan-btn primary' });
		exportBtn.addEventListener('click', async () => {
			try {
				await this.plugin.exportStudyPlanToICS();
			} catch (error) {
				console.error('Export ICS from view failed:', error);
			}
		});

		const refreshBtn = container.createEl('button', { text: '刷新', cls: 'study-plan-btn secondary' });
		refreshBtn.addEventListener('click', () => {
			this.render();
		});
	}

	private renderList(container: HTMLElement) {
		this.tasks.forEach((entry) => {
			const block = container.createDiv({ cls: 'study-day-block' });
			block.createEl('h3', { text: entry.date });

			entry.tasks.forEach((task) => {
				const taskRow = block.createDiv({ cls: 'study-task-row' });
				taskRow.createSpan({ text: '• ' });
				taskRow.createSpan({ text: task });
			});
		});
	}

	private renderCalendar(container: HTMLElement) {
		const taskMap = new Map<string, { text: string; full: string }[]>();
		this.tasks.forEach(t => taskMap.set(t.date, this.formatCalendarItems(t)));
		const todayStr = this.formatDate(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());

		const monthHeader = container.createDiv('study-calendar-header');
		monthHeader.createSpan({ text: this.formatMonth(this.currentMonth) });

		const grid = container.createDiv('study-calendar');

		const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
		const headerRow = grid.createDiv('study-calendar-row header');
		weekdays.forEach(d => headerRow.createDiv({ cls: 'study-calendar-cell header-cell', text: d }));

		const firstDay = new Date(this.currentMonth.getFullYear(), this.currentMonth.getMonth(), 1);
		const startWeekday = firstDay.getDay();
		const daysInMonth = new Date(this.currentMonth.getFullYear(), this.currentMonth.getMonth() + 1, 0).getDate();

		let row = grid.createDiv('study-calendar-row');

		for (let i = 0; i < startWeekday; i++) {
			row.createDiv({ cls: 'study-calendar-cell empty' });
		}

		for (let day = 1; day <= daysInMonth; day++) {
			if (row.children.length === 7) {
				row = grid.createDiv('study-calendar-row');
			}

			const dateStr = this.formatDate(this.currentMonth.getFullYear(), this.currentMonth.getMonth(), day);
			const cell = row.createDiv({ cls: 'study-calendar-cell' });
			const hasTask = taskMap.has(dateStr);
			const cellDate = new Date(this.currentMonth.getFullYear(), this.currentMonth.getMonth(), day);
			const isWeekend = cellDate.getDay() === 0 || cellDate.getDay() === 6;
			if (isWeekend) cell.addClass('weekend');
			if (dateStr === todayStr) cell.addClass('today');

			const dateEl = cell.createDiv({ cls: 'study-calendar-date', text: String(day) });
			if (hasTask) {
				cell.addClass('has-task');
				if (this.selectedDate === dateStr) cell.addClass('selected');
				dateEl.createSpan({ cls: 'dot' });

				const items = taskMap.get(dateStr) || [];
				const list = cell.createDiv({ cls: 'study-calendar-tasks' });
				items.slice(0, 2).forEach(item => {
					list.createDiv({ cls: 'study-calendar-task', text: item.text, title: item.full });
				});
				if (items.length > 2) {
					const rest = items.slice(2).map(i => i.full).join('\n');
					list.createDiv({ cls: 'study-calendar-task more', text: `+${items.length - 2} more`, title: rest });
				}

				const target = this.getFirstEntryTarget(dateStr);
				if (target) {
					cell.addClass('clickable');
					cell.addEventListener('click', () => {
						this.selectedDate = dateStr;
						this.render();
						this.openFileAt(target.path, target.line);
					});
				}
			}

			cell.addEventListener('click', () => {
				if (hasTask) {
					this.selectedDate = dateStr;
					this.render();
				}
			});
		}

		const detail = container.createDiv('study-calendar-detail');
		if (this.selectedDate && taskMap.has(this.selectedDate)) {
			detail.createEl('h4', { text: `${this.selectedDate} 的任务` });
			const timeline = detail.createDiv('study-timeline');
			const parsed = this.parseTimedTasks(this.getEntriesForDate(this.selectedDate) ?? []);
			parsed.forEach((item, idx) => {
				const row = timeline.createDiv({ cls: 'study-timeline-row' });
				const side = idx % 2 === 0 ? 'left' : 'right';
				row.addClass(`side-${side}`);
				if (item.filePath) {
					row.addClass('clickable');
					row.addEventListener('click', () => {
						this.openFileAt(item.filePath!, item.line);
					});
				}
				const bubble = row.createDiv({ cls: 'study-timeline-bubble' });
				const timeEl = bubble.createDiv({ cls: 'study-timeline-time', text: item.time });
				if (item.isRange) timeEl.addClass('is-range');
				if (!item.isRange && item.durationMinutes) {
					bubble.createDiv({ cls: 'study-timeline-duration', text: `约 ${item.durationMinutes} 分钟` });
				}
				const taskText = bubble.createDiv({ cls: 'study-timeline-task' });
				taskText.setText(item.label);
				const meta = bubble.createDiv({ cls: 'study-timeline-meta' });
				if (item.statusSymbol) meta.createSpan({ cls: 'status', text: item.statusSymbol });
				if (item.category) meta.createSpan({ cls: 'category', text: item.category });
			});
		} else {
			detail.createSpan({ text: '选择有任务的日期查看详情' });
		}
	}

	private parseTimedTasks(entries: TimedTask[]): TimedTask[] {
		const timed: TimedTask[] = [];
		const defaultDuration = Math.max(1, Math.floor(this.plugin.settings.studyPlan.defaultDurationMinutes || 60));

		entries.forEach(entry => {
			const rawEntry: any = entry;
			const label = rawEntry.label || rawEntry.raw || '任务';
			const start = rawEntry.startTime ? this.normalizeTime(rawEntry.startTime) : null;
			const end = rawEntry.endTime ? this.normalizeTime(rawEntry.endTime) : null;
			if (start && end) {
				timed.push({
					...rawEntry,
					time: `${start} - ${end}`,
					isRange: true,
					sortKey: this.toMinutes(start),
				});
			} else if (start) {
				timed.push({
					...rawEntry,
					time: start,
					isRange: false,
					sortKey: this.toMinutes(start),
					durationMinutes: rawEntry.durationMinutes ?? defaultDuration,
				});
			} else {
				timed.push({
					...rawEntry,
					time: '全天',
					isRange: false,
					sortKey: Number.MAX_SAFE_INTEGER,
				});
			}
		});

		return timed.sort((a, b) => a.sortKey - b.sortKey);
	}

	private normalizeTime(t: string): string {
		const [h, m] = t.split(':');
		return `${h.padStart(2, '0')}:${m}`;
	}

	private toMinutes(t: string): number {
		const [h, m] = t.split(':').map(Number);
		return h * 60 + m;
	}

	private truncate(text: string, max: number): string {
		if (text.length <= max) return text;
		return text.slice(0, max - 1) + '…';
	}

	private formatCalendarItems(task: StudyTask): { text: string; full: string }[] {
		const maxLen = 18;

		if (task.entries && task.entries.length > 0) {
			return task.entries.map(e => {
				const status = e.statusSymbol ? `${e.statusSymbol} ` : '';
				const cat = e.category ? `[${e.category}] ` : '';
				const time = e.startTime ? (e.endTime ? `${this.normalizeTime(e.startTime)}-${this.normalizeTime(e.endTime)} ` : `${this.normalizeTime(e.startTime)} `) : '';
				const full = `${status}${cat}${time}${e.label}`;
				return { full, text: this.truncate(full, maxLen) };
			});
		}

		return task.tasks.map(t => {
			const full = t;
			return { full, text: this.truncate(full, maxLen) };
		});
	}

	private getEntriesForDate(date: string | null): any[] | null {
		if (!date) return null;
		const item = this.tasks.find(t => t.date === date);
		if (!item) return null;
		if (item.entries && item.entries.length > 0) {
			return item.entries;
		}
		return (item.tasks || []).map(raw => ({
			label: raw
		}));
	}

	private getFirstEntryTarget(date: string): { path: string; line?: number } | null {
		const entries = this.getEntriesForDate(date);
		if (!entries) return null;
		const withFile = entries.find((e: any) => e.filePath);
		if (withFile) {
			return { path: withFile.filePath, line: withFile.line };
		}
		return null;
	}

	private async openFileAt(path: string, line?: number) {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) return;
		const workspace = this.app.workspace;
		let leaf = workspace.getMostRecentLeaf();
		if (!leaf || leaf.getViewState().pinned) {
			leaf = workspace.getLeaf(false);
		}
		if (!leaf) return;

		await leaf.openFile(file);
		workspace.revealLeaf(leaf);

		if (line != null) {
			const view = leaf.view as MarkdownView;
			if (view?.editor) {
				const targetLine = Math.max(0, line - 1);
				view.editor.setCursor({ line: targetLine, ch: 0 });
				view.editor.scrollIntoView(
					{ from: { line: targetLine, ch: 0 }, to: { line: targetLine, ch: 0 } },
					true
				);
				const lineText = view.editor.getLine(targetLine) ?? '';
				view.editor.setSelection(
					{ line: targetLine, ch: 0 },
					{ line: targetLine, ch: Math.max(1, lineText.length) }
				);
			}
		}
	}

	private async loadTasksForCurrentMonth() {
		this.tasks = [];

		// 如果未配置目录，则扫描整个 Vault
		await this.loadFromDailyNotes(this.plugin.settings.studyPlan.dailyNotesDir || '', false);

		if (this.tasks.length > 0 && !this.selectedDate) {
			const firstDate = new Date(this.tasks[0].date);
			if (!Number.isNaN(firstDate.getTime())) {
				this.currentMonth = new Date(firstDate.getFullYear(), firstDate.getMonth(), 1);
				this.selectedDate = this.tasks[0].date;
			}
		}
	}

	private async loadFromDailyNotes(rootInput: string, isFallback: boolean) {
		const root = rootInput.replace(/\/+$/, '');
		const categories = this.plugin.settings.studyPlan.categories.length > 0 ? this.plugin.settings.studyPlan.categories : ['Work', 'Self'];
		const files = this.app.vault.getFiles().filter(f => !root || f.path.startsWith(root));
		const monthKey = `${this.currentMonth.getFullYear()}-${String(this.currentMonth.getMonth() + 1).padStart(2, '0')}`;

		for (const f of files) {
			const date = this.extractDateFromPath(f.path, root);
			if (!date) continue;
			if (!date.startsWith(monthKey)) continue;
			const content = await this.app.vault.read(f);
			const parsed = parseDailyNote(content, date, categories, f.path);
			if (parsed) {
				this.tasks.push(parsed);
			}
		}

		this.tasks.sort((a, b) => a.date.localeCompare(b.date));

		// 如果指定目录没有数据且不是兜底模式，自动尝试全 Vault
		if (this.tasks.length === 0 && root && !isFallback) {
			await this.loadFromDailyNotes('', true);
		}
	}

	private extractDateFromPath(path: string, root: string): string | null {
		const dateInName = path.match(/(\d{4}-\d{2}-\d{2})/);
		if (dateInName) return dateInName[1];

		// attempt using directory structure root/YYYY/MM/DD*.md
		const rel = path.startsWith(root) ? path.slice(root.length).replace(/^\/+/, '') : path;
		const parts = rel.split('/');
		if (parts.length >= 3) {
			const year = parts[0].match(/^\d{4}$/) ? parts[0] : null;
			const month = parts[1].match(/^\d{1,2}$/) ? parts[1].padStart(2, '0') : null;
			const base = parts[2];
			const dayMatch = base.match(/^(\d{1,2})/);
			if (year && month && dayMatch) {
				const day = dayMatch[1].padStart(2, '0');
				return `${year}-${month}-${day}`;
			}
		}
		return null;
	}

	private formatMonth(d: Date): string {
		return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`;
	}

	private formatDate(year: number, month: number, day: number): string {
		const mm = String(month + 1).padStart(2, '0');
		const dd = String(day).padStart(2, '0');
		return `${year}-${mm}-${dd}`;
	}
}
