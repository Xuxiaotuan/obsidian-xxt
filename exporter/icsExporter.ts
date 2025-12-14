import { StudyPlanSettings, StudyTask } from '../studyplan-types';

const ICS_HEADER = 'BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//xxt magic//StudyPlan//EN\n';
const ICS_FOOTER = 'END:VCALENDAR';

const escapeICS = (value: string) => value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

const normalizeTime = (time: string): string => {
	const compact = time.replace(/:/g, '');
	if (/^\d{4}$/.test(compact)) return `${compact}00`;
	if (/^\d{6}$/.test(compact)) return compact;
	return '090000';
};

const addMinutes = (timeHHMMSS: string, minutes: number): string => {
	const hh = Number(timeHHMMSS.slice(0, 2));
	const mm = Number(timeHHMMSS.slice(2, 4));
	const total = hh * 60 + mm + minutes;
	const nh = Math.floor(total / 60) % 24;
	const nm = total % 60;
	return `${String(nh).padStart(2, '0')}${String(nm).padStart(2, '0')}${timeHHMMSS.slice(4, 6)}`;
};

const parseTaskLine = (raw: string): { start: string | null; end: string | null; label: string } => {
	const timeToken = '[0-2]?\\d:?\\d{2}';
	const rangeMatch = raw.match(new RegExp(`^(${timeToken})\\s*[-~]\\s*(${timeToken})\\s+(.*)$`));
	if (rangeMatch) {
		const [, start, end, rest] = rangeMatch;
		return { start: normalizeTime(start), end: normalizeTime(end), label: rest || raw };
	}
	const singleMatch = raw.match(new RegExp(`^(${timeToken})\\s+(.*)$`));
	if (singleMatch) {
		const [, start, rest] = singleMatch;
		return { start: normalizeTime(start), end: null, label: rest || raw };
	}
	return { start: null, end: null, label: raw };
};

export function generateICS(tasks: StudyTask[], settings: StudyPlanSettings): string {
	const startTime = normalizeTime(settings.eventStartTime);
	const alarmMinutes = Math.max(0, Math.floor(settings.defaultReminderMinutes));
	const defaultDurationMinutes = Math.max(1, Math.floor(settings.defaultDurationMinutes || 60));

	let body = ICS_HEADER;

	for (const day of tasks) {
		const datePart = day.date.replace(/-/g, '');

		const entries = day.entries && day.entries.length > 0
			? day.entries
			: day.tasks.map((raw) => {
				const parsed = parseTaskLine(raw);
				return {
					label: parsed.label || raw,
					start: parsed.start,
					end: parsed.end,
					raw
				};
			});

		entries.forEach((entryRaw: any, idx: number) => {
			const entry = entryRaw as any;
			const startToken = entry.startTime ?? entry.start ?? startTime;
			const endToken = entry.endTime ?? entry.end ?? addMinutes(startToken, defaultDurationMinutes);
			const start = `${datePart}T${normalizeTime(startToken)}`;
			const end = `${datePart}T${normalizeTime(endToken)}`;
			const summary = escapeICS((entry.statusSymbol ? `${entry.statusSymbol} ` : '') + (entry.label || '日程'));
			const description = escapeICS(entry.raw || entry.label || '');
			const uidSeed = `${day.date}-${idx}-${summary}`.replace(/\s+/g, '-');

			body += `BEGIN:VEVENT
UID:${uidSeed}@studyplan
DTSTAMP:${datePart}T${normalizeTime(startToken)}Z
DTSTART:${start}
DTEND:${end}
SUMMARY:${summary}
DESCRIPTION:${description}
`;

			if (alarmMinutes > 0) {
				body += `BEGIN:VALARM
TRIGGER:-PT${alarmMinutes}M
ACTION:DISPLAY
DESCRIPTION:${summary}
END:VALARM
`;
			}

			body += 'END:VEVENT\n';
		});
	}

	body += ICS_FOOTER;
	return body;
}
