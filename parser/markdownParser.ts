import { StudyTask } from '../studyplan-types';

const DATE_HEADING_REGEX = /^##\s+(\d{4}-\d{2}-\d{2})\s*$/;
const TASK_LINE_REGEX = /^\s*-\s+(.*)$/;

/**
 * 将学习计划 Markdown 解析为结构化数据
 */
export function parseStudyPlanMarkdown(content: string): StudyTask[] {
	const lines = content.split(/\r?\n/);
	const results: StudyTask[] = [];

	let currentDate: string | null = null;
	let currentTasks: string[] = [];

	const pushCurrent = () => {
		if (currentDate && currentTasks.length > 0) {
			results.push({ date: currentDate, tasks: currentTasks });
		}
		currentDate = null;
		currentTasks = [];
	};

	for (const line of lines) {
		const dateMatch = line.match(DATE_HEADING_REGEX);
		if (dateMatch) {
			pushCurrent();
			currentDate = dateMatch[1];
			continue;
		}

		if (currentDate) {
			const taskMatch = line.match(TASK_LINE_REGEX);
			if (taskMatch && taskMatch[1].trim()) {
				currentTasks.push(taskMatch[1].trim());
			}
		}
	}

	pushCurrent();
	return results;
}
