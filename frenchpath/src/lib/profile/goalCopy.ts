import * as m from '$lib/paraglide/messages';
import { daysUntilDate } from '$lib/utils/date';
import type { LearningGoal } from './types';

export function goalLabel(goal: LearningGoal): string {
	switch (goal) {
		case 'travel':
			return m.goal_label_travel();
		case 'delf_a2':
			return m.goal_label_delf_a2();
		case 'delf_b2':
			return m.goal_label_delf_b2();
		case 'work':
			return m.goal_label_work();
		case 'heritage':
			return m.goal_label_heritage();
		case 'general':
			return m.goal_label_general();
	}
}

export function homeSubtitleForGoal(goal: LearningGoal, examDate: string | null): string {
	if ((goal === 'delf_a2' || goal === 'delf_b2') && examDate) {
		const days = daysUntilDate(examDate);
		if (days !== null && days > 0) {
			const exam = goal === 'delf_b2' ? 'DELF B2' : 'DELF A2';
			return m.goal_subtitle_exam_countdown({ exam, days: String(days) });
		}
	}
	switch (goal) {
		case 'travel':
			return m.goal_subtitle_travel();
		case 'delf_a2':
			return m.goal_subtitle_delf_a2();
		case 'delf_b2':
			return m.goal_subtitle_delf_b2();
		case 'work':
			return m.goal_subtitle_work();
		case 'heritage':
			return m.goal_subtitle_heritage();
		case 'general':
			return m.home_subtitle();
	}
}
