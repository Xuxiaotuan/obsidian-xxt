import { ScheduleEntry, StudyTask } from '../studyplan-types';

const headingRegex = /^##\s+(.*)$/;
const checkboxRegex = /^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/;

const timeToken = '[0-2]?\\d:?\\d{2}';
const rangeRegex = new RegExp(`^(${timeToken})\\s*[-~]\\s*(${timeToken})\\s+(.*)$`);
const singleRegex = new RegExp(`^(${timeToken})\\s+(.*)$`);

function extractTimePrefix(text: string): { time: string | null; label: string } {
	const range = text.match(rangeRegex);
	if (range) return { time: `${normalizeTime(range[1])}-${normalizeTime(range[2])}`, label: range[3] };
	const single = text.match(singleRegex);
	if (single) return { time: normalizeTime(single[1]), label: single[2] };
	return { time: null, label: text };
}

function normalizeTime(raw: string): string {
	const parts = raw.split(':');
	const hh = parts[0].padStart(2, '0');
	const mm = parts[1] || '00';
	return `${hh}:${mm}`;
}

export function parseDailyNote(content: string, date: string, categories: string[], filePath?: string): StudyTask | null {
	const lines = content.split(/\r?\n/);
	let currentCategory: string | null = null;
	const results: string[] = [];
	const entries: ScheduleEntry[] = [];

	for (let idx = 0; idx < lines.length; idx++) {
		const line = lines[idx];
		const heading = line.match(headingRegex);
		if (heading) {
			currentCategory = heading[1].trim();
			continue;
		}

		if (!currentCategory || !categories.includes(currentCategory)) continue;

		const checkbox = line.match(checkboxRegex);
		if (checkbox) {
			const status = checkbox[1].toLowerCase() === 'x' ? '✅' : '❌';
			const text = checkbox[2].trim();
			const timeInfo = extractTimePrefix(text);
			const label = timeInfo.time ? `${timeInfo.time} ${status} ${timeInfo.label}` : `${status} ${text}`;
			results.push(label);

			const entry: ScheduleEntry = {
				raw: text,
				label: timeInfo.label || text,
				category: currentCategory || undefined,
				status: status === '✅' ? 'done' : 'todo',
				statusSymbol: status,
				startTime: timeInfo.time ? timeInfo.time.split('-')[0]?.trim() : undefined,
				endTime: timeInfo.time && timeInfo.time.includes('-') ? timeInfo.time.split('-')[1]?.trim() : undefined,
				filePath,
				line: idx + 1
			};
			entries.push(entry);
		}
	}

	if (results.length === 0) return null;
	return { date, tasks: results, entries };
}
