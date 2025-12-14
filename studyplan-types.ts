export interface StudyTask {
	date: string; // YYYY-MM-DD
	tasks: string[];
	entries?: ScheduleEntry[];
}

export interface StudyPlanSettings {
	/** 事件默认开始时间，格式 HHmmss，例如 090000 */
	eventStartTime: string;
	/** 提前提醒的分钟数，0 表示不生成提醒 */
	defaultReminderMinutes: number;
	/** 单个时间任务的默认持续时间（分钟） */
	defaultDurationMinutes: number;
	/** 导出 ICS 文件的目标文件夹，留空则与源文件同级 */
	icsFolderPath: string;
	/** 每日笔记根目录（相对 Vault），用于自动解析 Work/Self 任务 */
	dailyNotesDir: string;
	/** 需要解析的分类标题 */
	categories: string[];
}

export interface ScheduleEntry {
	raw: string;
	label: string;
	category?: string;
	status?: 'done' | 'todo';
	statusSymbol?: string;
	startTime?: string; // HH:mm
	endTime?: string;   // HH:mm
	filePath?: string;
	line?: number;
}

export const DEFAULT_STUDY_PLAN_SETTINGS: StudyPlanSettings = {
	eventStartTime: '090000',
	defaultReminderMinutes: 0,
	defaultDurationMinutes: 60,
	icsFolderPath: '',
	dailyNotesDir: '',
	categories: ['Work', 'Self']
};
