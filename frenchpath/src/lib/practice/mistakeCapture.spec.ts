import { beforeEach, describe, expect, it } from 'vitest';
import { resetDatabase } from '../db/db';
import * as mistakesRepo from '../db/repositories/mistakes';
import type { Exercise } from '../content/schema';
import { recordObjectiveMistake, summarizeWrongAnswer } from './mistakeCapture';

beforeEach(async () => {
	await resetDatabase();
});

const sampleMcq: Exercise = {
	type: 'mcq',
	id: 'ex-mcq-1',
	prompt: 'How do you say hello?',
	options: ['Bonjour', 'Merci', 'Bonsoir'],
	answerIndex: 0
};

const sampleCloze: Exercise = {
	type: 'cloze',
	id: 'ex-cloze-1',
	text: "J'{{}} vingt ans.",
	answer: 'ai',
	accept: []
};

const sampleSpeak: Exercise = {
	type: 'speak',
	id: 'ex-speak-1',
	phrase: 'Bonjour !'
};

describe('mistakeCapture & mistakesRepo lifecycle', () => {
	it('summarizes objective wrong answers and skips subjective speak/productive exercises', () => {
		expect(summarizeWrongAnswer(sampleMcq, { type: 'mcq', selectedIndex: 1 })).toBe('Merci');
		expect(summarizeWrongAnswer(sampleCloze, { type: 'cloze', text: ' suis ' })).toBe('suis');
		expect(summarizeWrongAnswer(sampleSpeak, { type: 'speak', overall: 'retry' })).toBeNull();
	});

	it('records, increments, resolves, and re-opens mistakes atomically', async () => {
		const first = await recordObjectiveMistake({
			source: 'lesson',
			unitId: 'a1-unit-01',
			cefrLevel: 'A1',
			exercise: sampleCloze,
			response: { type: 'cloze', text: 'suis' },
			rubricRuleIds: ['avoir-age'],
			now: 1_000
		});
		expect(first?.id).toBe('a1-unit-01::ex-cloze-1');
		expect(first?.missCount).toBe(1);
		expect(first?.resolvedAt).toBeNull();

		const second = await recordObjectiveMistake({
			source: 'checkpoint',
			unitId: 'a1-unit-01',
			cefrLevel: 'A1',
			exercise: sampleCloze,
			response: { type: 'cloze', text: 'est' },
			rubricRuleIds: ['verb-agreement'],
			now: 2_000
		});
		expect(second?.missCount).toBe(2);
		expect(second?.lastWrongAnswer).toBe('est');
		expect(second?.rubricRuleIds).toEqual(['avoir-age', 'verb-agreement']);

		const resolved = await mistakesRepo.resolveMistake('a1-unit-01::ex-cloze-1', 3_000);
		expect(resolved?.resolvedAt).toBe(3_000);
		expect(await mistakesRepo.countActiveMistakes()).toBe(0);

		// Missing again re-opens the mistake and increments missCount.
		const reopened = await recordObjectiveMistake({
			source: 'lesson',
			unitId: 'a1-unit-01',
			cefrLevel: 'A1',
			exercise: sampleCloze,
			response: { type: 'cloze', text: 'suis' },
			now: 4_000
		});
		expect(reopened?.resolvedAt).toBeNull();
		expect(reopened?.missCount).toBe(3);
		expect(await mistakesRepo.countActiveMistakes()).toBe(1);
	});

	it('clamps oversized wrong answers to the backup schema ceiling', async () => {
		const huge = 'a'.repeat(900);
		const saved = await recordObjectiveMistake({
			source: 'lesson',
			unitId: 'a1-unit-01',
			cefrLevel: 'A1',
			exercise: sampleCloze,
			response: { type: 'cloze', text: huge },
			now: 5_000
		});
		expect(saved?.lastWrongAnswer).toHaveLength(512);
	});
});
