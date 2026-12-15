import * as m from '$lib/paraglide/messages';
import type { GateDefinition, LockReasonDescriptor } from '$lib/lesson/gates';
import type { Skill } from '$lib/db/schema';
import type { ExamSkill } from '$lib/exam/types';

export function formatGateLabel(gate: GateDefinition): string {
	if (gate.kind === 'milestone') {
		return m.gate_milestone_label({ level: gate.cefrLevel });
	}
	return m.gate_checkpoint_label({
		level: gate.cefrLevel,
		number: String(gate.bandOrder ?? 1),
		range: gate.unitRange ?? ''
	});
}

export function formatLockReason(desc: LockReasonDescriptor | null): string | null {
	if (!desc) return null;
	if (desc.kind === 'complete_unit') {
		return m.gate_lock_complete_unit({ title: desc.unitTitle });
	}
	return m.gate_lock_pass_gate({ label: formatGateLabel(desc.gate) });
}

export function formatLockReasonMap(
	descriptors: Map<string, LockReasonDescriptor | null>
): Map<string, string | null> {
	const map = new Map<string, string | null>();
	for (const [id, desc] of descriptors) {
		map.set(id, formatLockReason(desc));
	}
	return map;
}

export function formatSkillName(skill: Skill): string {
	switch (skill) {
		case 'listening':
			return m.weak_skill_listening();
		case 'reading':
			return m.weak_skill_reading();
		case 'spokenInteraction':
			return m.weak_skill_speaking_interaction();
		case 'spokenProduction':
			return m.weak_skill_speaking_production();
		case 'writing':
			return m.weak_skill_writing();
	}
}

export function formatExamSkill(skill: ExamSkill): string {
	switch (skill) {
		case 'listening':
			return m.exam_skill_listening();
		case 'reading':
			return m.exam_skill_reading();
		case 'writing':
			return m.exam_skill_writing();
		case 'speaking':
			return m.exam_skill_speaking();
	}
}

export function formatNextDueLabel(raw: string | null): string | null {
	if (!raw) return null;
	if (raw === 'under 1h') return m.queue_next_under_hour();
	const match = /^(\d+)h$/.exec(raw);
	if (match) return m.queue_next_hours({ hours: match[1]! });
	return raw;
}

export function cocoProgress(totalXp: number): { level: number; percent: number } {
	const MAX_LEVEL = 10;
	const XP_PER_LEVEL = 250;
	const level = Math.min(MAX_LEVEL, Math.floor(totalXp / XP_PER_LEVEL) + 1);
	if (level >= MAX_LEVEL) return { level: MAX_LEVEL, percent: 100 };
	return { level, percent: ((totalXp % XP_PER_LEVEL) / XP_PER_LEVEL) * 100 };
}
