import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import {
	test,
	expect,
	localDayKey,
	readFullIdbState,
	seedReviewHistoryForOptimizer
} from './fixtures';
import {
	gotoHome,
	passBridgeQuiz,
	reviewUntilDone,
	seedUnlockedCheckpoint,
	seedUnlockedExam,
	skipOnboardingViaIdb
} from '../helpers';
import { unitSchema, type Exercise, type Unit } from '../../src/lib/content/schema.js';
import { DELF_A2 } from '../../src/content/exams/delf-a2.js';

test.skip(({ isMobile }) => isMobile, 'Exercise & scoring boundary matrix runs once on desktop');

const repoRoot = path.join(fileURLToPath(import.meta.url), '..', '..', '..');

function loadUnit(unitId: string): Unit {
	const match = unitId.match(/^(a1|a2|b1|b2|c1)-unit-(\d{2})$/);
	if (!match) throw new Error(`Unknown unit id: ${unitId}`);
	const filePath = path.join(repoRoot, 'src/content/packs', match[1]!, `unit-${match[2]}.json`);
	return unitSchema.parse(JSON.parse(readFileSync(filePath, 'utf8')));
}

async function dismissConfidencePulseIfShown(page: Page): Promise<void> {
	const pulse = page.getByTestId('confidence-pulse');
	if (await pulse.isVisible().catch(() => false)) {
		await page.getByTestId('confidence-ok').click();
	}
}

async function submitExerciseExact(page: Page, ex: Exercise, correct: boolean): Promise<void> {
	switch (ex.type) {
		case 'mcq': {
			const idx = correct ? ex.answerIndex : (ex.answerIndex + 1) % ex.options.length;
			await page.locator(`[data-testid="mcq-option"][data-option-index="${idx}"]`).click();
			break;
		}
		case 'gender': {
			const targetGender = correct
				? ex.answer
				: ex.answer === 'masculine'
					? 'feminine'
					: 'masculine';
			const art =
				targetGender === 'feminine'
					? ex.articleStyle === 'definite'
						? 'la'
						: 'une'
					: ex.articleStyle === 'definite'
						? 'le'
						: 'un';
			await page
				.locator('[data-testid="gender-option"]')
				.filter({ hasText: new RegExp(`^\\d*\\s*${art} `) })
				.first()
				.click();
			break;
		}
		case 'cloze':
			await page.getByTestId('cloze-input').fill(correct ? ex.answer : 'zzz_wrong_answer');
			break;
		case 'dictation':
			await page.getByTestId('dictation-play').click();
			await page.getByTestId('text-answer').fill(correct ? ex.answer : 'zzz_wrong_answer');
			break;
		case 'translation':
		case 'conjugation':
		case 'listening':
			await page.getByTestId('text-answer').fill(correct ? ex.answer : 'zzz_wrong_answer');
			break;
		case 'reorder': {
			const sequence = correct ? ex.words : [...ex.words].reverse();
			for (const word of sequence) {
				const exact = new RegExp(`^${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
				await page
					.locator('[data-testid="reorder-word"]')
					.filter({ hasText: exact })
					.first()
					.click();
			}
			break;
		}
		case 'matching': {
			const selects = page.locator('[data-testid="matching-select"]');
			for (let i = 0; i < ex.pairs.length; i++) {
				const value = correct ? ex.pairs[i]!.right : ex.pairs[(i + 1) % ex.pairs.length]!.right;
				await selects.nth(i).selectOption({ value });
			}
			break;
		}
		case 'reading': {
			for (let q = 0; q < ex.questions.length; q++) {
				const qDef = ex.questions[q]!;
				const oi = correct ? qDef.answerIndex : (qDef.answerIndex + 1) % qDef.options.length;
				await page
					.getByTestId('reading-question')
					.nth(q)
					.locator(`[data-testid="reading-option"][data-option-index="${oi}"]`)
					.click();
			}
			break;
		}
		case 'productive': {
			const boxes = page.getByTestId('productive-rubric-check');
			const count = await boxes.count();
			for (let i = 0; i < Math.min(count, ex.minChecks); i++) {
				await boxes.nth(i).check();
			}
			break;
		}
		case 'speak': {
			if (correct) {
				const rec = page.getByTestId('speak-record');
				await rec.click();
				await expect(rec).toHaveAttribute('aria-pressed', 'true');
				await rec.click();
			} else {
				const rec = page.getByTestId('speak-record');
				await rec.click();
				await expect(rec).toHaveAttribute('aria-pressed', 'true');
				await rec.click();
			}
			break;
		}
	}
}

async function advanceThroughLessonUntil(
	page: Page,
	unit: Unit,
	targetIndex: number
): Promise<void> {
	await page.goto(`/learn/${unit.id}`);
	await page.getByTestId('start-lesson').click();
	const bridgeContinue = page.getByTestId('bridge-quiz-continue');
	if (await bridgeContinue.isVisible().catch(() => false)) {
		await passBridgeQuiz(page);
	}
	for (let i = 0; i < targetIndex; i++) {
		await submitExerciseExact(page, unit.exercises[i]!, true);
		await expect(page.getByTestId('check')).toBeEnabled();
		await page.getByTestId('check').click();
		await page.getByTestId('continue').click();
		await dismissConfidencePulseIfShown(page);
	}
}

async function runDelfA2Exam(
	page: Page,
	opts: {
		listeningCorrect: boolean;
		readingCorrect: boolean;
		writingChecks: number;
		speakingChecks: number;
	}
): Promise<void> {
	await page.goto('/exam/delf-a2');
	await page.getByTestId('start-exam').click();

	for (const section of DELF_A2.sections) {
		if ('items' in section) {
			const correct = section.skill === 'listening' ? opts.listeningCorrect : opts.readingCorrect;
			for (const item of section.items) {
				await submitExerciseExact(page, item, correct);
				await expect(page.getByTestId('exam-check')).toBeEnabled();
				await page.getByTestId('exam-check').click();
				await page.getByTestId('exam-continue').click();
			}
		} else {
			const checks = section.skill === 'writing' ? opts.writingChecks : opts.speakingChecks;
			const boxes = page.locator('input[type="checkbox"]');
			await expect(page.getByTestId('exam-submit-section')).toBeVisible();
			for (let i = 0; i < checks; i++) {
				await boxes.nth(i).check();
			}
			await page.getByTestId('exam-submit-section').click();
		}
	}

	const examResult = page.getByTestId('exam-result');
	await expect(examResult).toBeVisible({ timeout: 15_000 });
	await expect(examResult).toHaveAttribute('data-saved', 'true', { timeout: 15_000 });
	const skipCelebration = page.getByTestId('celebration-skip');
	if (await skipCelebration.isVisible().catch(() => false)) {
		await skipCelebration.click();
	}
}

test('EX-1: ReorderExercise enforces full placement before Check, supports tile undo, reveals canonical answer on wrong order, and grades exact order', async ({
	page
}) => {
	const unit = loadUnit('a1-unit-01');
	const firstReorderIdx = unit.exercises.findIndex((e) => e.type === 'reorder');
	expect(firstReorderIdx).toBeGreaterThan(-1);
	const reorderEx = unit.exercises[firstReorderIdx] as Extract<Exercise, { type: 'reorder' }>;

	await gotoHome(page);
	await advanceThroughLessonUntil(page, unit, firstReorderIdx);

	const check = page.getByTestId('check');
	const bankWords = page.getByTestId('reorder-word');
	const placedWords = page.getByTestId('reorder-placed');

	// Initially Check is disabled.
	await expect(check).toBeDisabled();
	expect(await bankWords.count()).toBe(reorderEx.words.length);

	// Place one tile -> Check stays disabled while partial.
	await bankWords.first().click();
	expect(await placedWords.count()).toBe(1);
	await expect(check).toBeDisabled();

	// Click placed tile -> undoes placement back to the bank.
	await placedWords.first().click();
	expect(await placedWords.count()).toBe(0);
	expect(await bankWords.count()).toBe(reorderEx.words.length);

	// Place in intentionally reversed order -> submit -> canonical answer revealed.
	for (const word of [...reorderEx.words].reverse()) {
		const exact = new RegExp(`^${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
		await bankWords.filter({ hasText: exact }).first().click();
	}
	await expect(check).toBeEnabled();
	await check.click();
	await expect(page.getByText(reorderEx.words.join(' '))).toBeVisible();
	await page.getByTestId('continue').click();
	await dismissConfidencePulseIfShown(page);

	// Advance to the second reorder exercise in a1-unit-01 and solve it accurately.
	const secondReorderIdx = unit.exercises.findIndex(
		(e, idx) => idx > firstReorderIdx && e.type === 'reorder'
	);
	expect(secondReorderIdx).toBeGreaterThan(firstReorderIdx);
	for (let i = firstReorderIdx + 1; i < secondReorderIdx; i++) {
		await submitExerciseExact(page, unit.exercises[i]!, true);
		await page.getByTestId('check').click();
		await page.getByTestId('continue').click();
		await dismissConfidencePulseIfShown(page);
	}
	const secondReorder = unit.exercises[secondReorderIdx] as Extract<Exercise, { type: 'reorder' }>;
	for (const word of secondReorder.words) {
		const exact = new RegExp(`^${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
		await bankWords.filter({ hasText: exact }).first().click();
	}
	await expect(check).toBeEnabled();
	await check.click();
	await expect(page.getByTestId('feedback')).toHaveClass(/\bfeedback-correct\b/);
});

test('EX-2: Matching partial-select gate, GenderExercise 1/2 keyboard shortcuts, and ProductiveExercise minChecks gate + model reveal', async ({
	page
}) => {
	const unit1 = loadUnit('a1-unit-01');
	const matchingIdx = unit1.exercises.findIndex((e) => e.type === 'matching');
	const matchingEx = unit1.exercises[matchingIdx] as Extract<Exercise, { type: 'matching' }>;

	await gotoHome(page, { placedLevel: 'B1' });

	// 1. MatchingExercise partial-select keeps Check disabled until every row is selected.
	await advanceThroughLessonUntil(page, unit1, matchingIdx);
	const selects = page.getByTestId('matching-select');
	const check = page.getByTestId('check');
	await selects.nth(0).selectOption({ value: matchingEx.pairs[0]!.right });
	await expect(check).toBeDisabled();
	for (let i = 1; i < matchingEx.pairs.length; i++) {
		await selects.nth(i).selectOption({ value: matchingEx.pairs[i]!.right });
	}
	await expect(check).toBeEnabled();
	await check.click();
	await expect(page.getByTestId('feedback')).toHaveClass(/\bfeedback-correct\b/);

	// 2. GenderExercise on a1-unit-02 (index 0: le père, masculine) accepts keyboard 1/2 shortcuts.
	const unit2 = loadUnit('a1-unit-02');
	await advanceThroughLessonUntil(page, unit2, 0);
	const genderOpts = page.getByTestId('gender-option');
	await expect(genderOpts).toHaveCount(2);
	await expect(check).toBeDisabled();

	await page.keyboard.press('2');
	await expect(genderOpts.nth(1)).toHaveAttribute('aria-pressed', 'true');
	await expect(check).toBeEnabled();

	await page.keyboard.press('1');
	await expect(genderOpts.nth(0)).toHaveAttribute('aria-pressed', 'true');
	await check.click();
	await expect(page.getByTestId('feedback')).toHaveClass(/\bfeedback-correct\b/);

	// 3. ProductiveExercise on b1-unit-01 enforces minChecks (3 of 4) before Check, then reveals modelAnswer.
	const b1Unit = loadUnit('b1-unit-01');
	const prodIdx = b1Unit.exercises.findIndex((e) => e.type === 'productive');
	expect(prodIdx).toBeGreaterThan(-1);
	const prodEx = b1Unit.exercises[prodIdx] as Extract<Exercise, { type: 'productive' }>;

	await advanceThroughLessonUntil(page, b1Unit, prodIdx);
	const boxes = page.getByTestId('productive-rubric-check');
	await expect(boxes).toHaveCount(prodEx.rubric.length);
	await expect(page.getByTestId('productive-model-details')).toHaveCount(0);

	// Check fewer than minChecks -> Check stays disabled.
	for (let i = 0; i < prodEx.minChecks - 1; i++) {
		await boxes.nth(i).check();
	}
	await expect(check).toBeDisabled();

	// Check minChecks-th box -> Check enables -> submit -> model answer details appear and open.
	await boxes.nth(prodEx.minChecks - 1).check();
	await expect(check).toBeEnabled();
	await check.click();

	const modelDetails = page.getByTestId('productive-model-details');
	await expect(modelDetails).toBeVisible();
	await modelDetails.locator('summary').click();
	await expect(modelDetails).toHaveAttribute('open', '');
});

test('EX-3: ReadingExercise multi-question draft revision before Check and typographic folding in French text inputs', async ({
	page
}) => {
	// 1. Typographic folding on a1-unit-01 cloze exercise #10 ("s'il vous plaît"):
	// curly apostrophe U+2019, stripped accent, outer spaces must grade correct.
	const unit1 = loadUnit('a1-unit-01');
	const svpIdx = unit1.exercises.findIndex((e) => e.id === 'a1-u1-ex10');
	expect(svpIdx).toBeGreaterThan(-1);

	await gotoHome(page);
	await advanceThroughLessonUntil(page, unit1, svpIdx);
	await page.getByTestId('cloze-input').fill('  s\u2019il vous plait  ');
	await page.getByTestId('check').click();
	await expect(page.getByTestId('feedback')).toHaveClass(/\bfeedback-correct\b/);

	// 2. ReadingExercise multi-question draft revision on DELF A2 (delf-a2-r3 has 2 questions).
	await seedUnlockedExam(page, 'A2');
	await page.goto('/exam/delf-a2');
	await page.getByTestId('start-exam').click();

	// Clear listening section (5 dictations) and reading items r1 + r2 to reach r3 (reading).
	const listening = DELF_A2.sections[0]!;
	if ('items' in listening) {
		for (const item of listening.items) {
			await submitExerciseExact(page, item, true);
			await page.getByTestId('exam-check').click();
			await page.getByTestId('exam-continue').click();
		}
	}
	const reading = DELF_A2.sections[1]!;
	if ('items' in reading) {
		for (let i = 0; i < 2; i++) {
			await submitExerciseExact(page, reading.items[i]!, true);
			await page.getByTestId('exam-check').click();
			await page.getByTestId('exam-continue').click();
		}
	}

	const questions = page.getByTestId('reading-question');
	const examCheck = page.getByTestId('exam-check');
	await expect(questions).toHaveCount(2);
	await expect(examCheck).toBeDisabled();

	// Pick Q1 option 0 -> Check stays disabled while Q2 is unanswered.
	const q0Opt0 = questions.nth(0).locator('[data-testid="reading-option"][data-option-index="0"]');
	const q0Opt3 = questions.nth(0).locator('[data-testid="reading-option"][data-option-index="3"]');
	const q1Opt0 = questions.nth(1).locator('[data-testid="reading-option"][data-option-index="0"]');
	const q1Opt1 = questions.nth(1).locator('[data-testid="reading-option"][data-option-index="1"]');

	await q0Opt0.click();
	await expect(q0Opt0).toHaveAttribute('aria-pressed', 'true');
	await expect(examCheck).toBeDisabled();

	// Revise Q1 choice before answering Q2 -> Q1 updates without wiping state.
	await q0Opt3.click();
	await expect(q0Opt3).toHaveAttribute('aria-pressed', 'true');
	await expect(q0Opt0).toHaveAttribute('aria-pressed', 'false');
	await expect(examCheck).toBeDisabled();

	// Pick Q2 wrong first, then revise Q2 to canonical answer before submitting.
	await q1Opt0.click();
	await expect(examCheck).toBeEnabled();
	await q1Opt1.click();
	await expect(q1Opt1).toHaveAttribute('aria-pressed', 'true');

	await examCheck.click();
	await expect(q0Opt3).toHaveClass(/option-correct/);
	await expect(q1Opt1).toHaveClass(/option-correct/);
});

test('EX-4: Lesson < 60% threshold withholds skillProfile updates while 100% replay awards exact improvement-delta XP and populates skillProfile', async ({
	page
}) => {
	test.setTimeout(90_000);
	const unit = loadUnit('a1-unit-01');

	// Configure ASR stub so speak exercise "Bonjour, je m'appelle Priya" grades 'good' when requested.
	await page.addInitScript(() => {
		localStorage.setItem(
			'fp-e2e-stub-asr',
			JSON.stringify([
				{ word: 'bonjour', conf: 1 },
				{ word: 'je', conf: 1 },
				{ word: "m'appelle", conf: 1 },
				{ word: 'priya', conf: 1 }
			])
		);
	});
	await gotoHome(page);

	// Pass 1: answer only 5 of 17 correctly (29% < 60% threshold). Note: speak exercise (idx 8) grades
	// good with the stub above, so make indices 0..3 + 8 correct (5 total) and all others wrong.
	await page.goto('/learn/a1-unit-01');
	await page.getByTestId('start-lesson').click();
	if (
		await page
			.getByTestId('bridge-quiz-continue')
			.isVisible()
			.catch(() => false)
	) {
		await passBridgeQuiz(page);
	}
	const pass1CorrectSet = new Set([0, 1, 2, 3, 8]);
	for (let i = 0; i < unit.exercises.length; i++) {
		await submitExerciseExact(page, unit.exercises[i]!, pass1CorrectSet.has(i));
		await page.getByTestId('check').click();
		await page.getByTestId('continue').click();
		await dismissConfidencePulseIfShown(page);
	}
	await expect(page.getByTestId('summary')).toBeVisible({ timeout: 15_000 });

	const afterFail = await readFullIdbState(page);
	expect(afterFail.progress).toHaveLength(1);
	expect(afterFail.progress[0]?.score).toBe(29);
	expect(afterFail.progress[0]?.bestCorrect).toBe(5);
	expect(afterFail.srsCards).toHaveLength(15);
	expect(afterFail.skillProfile).toHaveLength(0);
	expect(afterFail.stats[0]?.xp).toBe(50);

	// Pass 2: replay with 100% accuracy (17/17) -> delta XP = (17 - 5) * 10 = +120 (total 170), skillProfile populated.
	await page.goto('/learn/a1-unit-01');
	await page.getByTestId('start-lesson').click();
	if (
		await page
			.getByTestId('bridge-quiz-continue')
			.isVisible()
			.catch(() => false)
	) {
		await passBridgeQuiz(page);
	}
	for (let i = 0; i < unit.exercises.length; i++) {
		await submitExerciseExact(page, unit.exercises[i]!, true);
		await page.getByTestId('check').click();
		await page.getByTestId('continue').click();
		await dismissConfidencePulseIfShown(page);
	}
	await expect(page.getByTestId('summary')).toBeVisible({ timeout: 15_000 });

	const afterPerfect = await readFullIdbState(page);
	expect(afterPerfect.progress[0]?.score).toBe(100);
	expect(afterPerfect.progress[0]?.bestCorrect).toBe(17);
	expect(afterPerfect.progress[0]?.attempts).toBe(2);
	expect(afterPerfect.stats[0]?.xp).toBe(170);
	expect(afterPerfect.skillProfile.length).toBeGreaterThan(0);
});

test('EX-5: Checkpoint g1 exposes hints on Easy tier and hides hint button completely on Hard tier', async ({
	page
}) => {
	await gotoHome(page, { difficultyTier: 'easy' });
	await seedUnlockedCheckpoint(page, 'g1');

	// Easy tier: maxHints = 2 -> button visible, clicking increments counter to 1/2.
	await page.goto('/checkpoint/g1');
	await page.getByTestId('checkpoint-start').click();
	const hintBtn = page.getByTestId('checkpoint-hint');
	await expect(hintBtn).toBeVisible();
	await expect(page.getByText('0/2')).toBeVisible();
	await hintBtn.click();
	await expect(page.getByText('1/2')).toBeVisible();

	// Hard tier: maxHints = 0 -> hint button must not render at all.
	await skipOnboardingViaIdb(page, { difficultyTier: 'hard' });
	await page.goto('/checkpoint/g1');
	await page.getByTestId('checkpoint-start').click();
	await expect(page.getByTestId('checkpoint-check')).toBeVisible();
	await expect(page.getByTestId('checkpoint-hint')).toHaveCount(0);
});

test('EX-6: DELF A2 eliminatory < 5/25 fails at 75/100 (RECALE, 0 XP, 0 streak), passing retake awards XP once, and 100/100 retake upgrades score with 0 duplicate XP', async ({
	page
}) => {
	test.setTimeout(90_000);
	await gotoHome(page, { difficultyTier: 'regular' });
	await seedUnlockedExam(page, 'A2');

	// Attempt 1: 25 + 25 + 25 + 0 = 75/100 -> Speaking < 5/25 triggers note éliminatoire -> RECALÉ.
	await runDelfA2Exam(page, {
		listeningCorrect: true,
		readingCorrect: true,
		writingChecks: 5,
		speakingChecks: 0
	});
	await expect(page.getByTestId('exam-result')).toContainText('75 / 100');
	await expect(page.getByTestId('exam-result')).toContainText('RECALÉ');

	const afterElim = await readFullIdbState(page);
	const examRec1 = afterElim.assessments.find((a) => a.assessmentId === 'delf_mock:a2');
	expect(examRec1?.score).toBe(75);
	expect(examRec1?.xpAwarded).toBe(0);
	expect(afterElim.stats.reduce((s, r) => s + Number(r.xp ?? 0), 0)).toBe(0);
	expect(Number(afterElim.streak[0]?.currentStreak ?? 0)).toBe(0);

	await page.goto('/progress');
	await expect(
		page.locator('[data-testid="passport-stamp"][data-stamp-id="delf_a2"]')
	).toHaveAttribute('data-earned', 'false');

	// Attempt 2: 25 + 25 + 25 + 5 = 80/100 (1 speaking rubric check = 5/25 >= 5) -> ADMIS + 150 XP.
	await runDelfA2Exam(page, {
		listeningCorrect: true,
		readingCorrect: true,
		writingChecks: 5,
		speakingChecks: 1
	});
	await expect(page.getByTestId('exam-result')).toContainText('80 / 100');
	await expect(page.getByTestId('exam-result')).toContainText('ADMIS');
	await expect(page.getByTestId('exam-result')).toContainText('+150 XP');

	const afterPass = await readFullIdbState(page);
	const examRec2 = afterPass.assessments.find((a) => a.assessmentId === 'delf_mock:a2');
	expect(examRec2?.score).toBe(80);
	expect(examRec2?.xpAwarded).toBe(150);
	expect(afterPass.stats.reduce((s, r) => s + Number(r.xp ?? 0), 0)).toBe(150);
	expect(Number(afterPass.streak[0]?.currentStreak ?? 0)).toBe(1);

	await page.goto('/progress');
	await expect(
		page.locator('[data-testid="passport-stamp"][data-stamp-id="delf_a2"]')
	).toHaveAttribute('data-earned', 'true');

	// Attempt 3: 100/100 retake -> updates personal-best score on /progress with ZERO duplicate XP.
	await runDelfA2Exam(page, {
		listeningCorrect: true,
		readingCorrect: true,
		writingChecks: 5,
		speakingChecks: 5
	});
	await expect(page.getByTestId('exam-result')).toContainText('100 / 100');
	await expect(page.getByTestId('exam-result')).toContainText('ADMIS');
	await expect(page.getByTestId('exam-result')).not.toContainText('+150 XP');

	const afterRetake = await readFullIdbState(page);
	const examRec3 = afterRetake.assessments.find((a) => a.assessmentId === 'delf_mock:a2');
	expect(examRec3?.score).toBe(100);
	expect(afterRetake.stats.reduce((s, r) => s + Number(r.xp ?? 0), 0)).toBe(150);

	await page.goto('/progress');
	await expect(page.getByTestId('assessment-history')).toContainText('100/100');
});

test('EX-7: Streak freeze bridges a 2-day gap vs 3-day break, and 500th review triggers real FSRS WASM worker weight tuning and reset', async ({
	page
}) => {
	test.setTimeout(90_000);
	const unit1 = loadUnit('a1-unit-01');
	const cardIds = unit1.cards.map((c) => `${unit1.id}:${c.id}`);

	await gotoHome(page);

	// 1. Verify 3-day gap (even with freeze) displays effective streak 0 on /progress.
	const threeDaysAgo = localDayKey(-3);
	await page.evaluate(async (lastDate) => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath', 2);
			req.onerror = () => reject(req.error);
			req.onsuccess = () => resolve(req.result);
		});
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction('streak', 'readwrite');
			tx.objectStore('streak').put({
				id: 'streak',
				currentStreak: 5,
				longestStreak: 5,
				lastActiveDate: lastDate,
				freezesAvailable: 1,
				freezesUsed: 0
			});
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onerror = () => reject(tx.error);
		});
	}, threeDaysAgo);

	await page.goto('/progress');
	await expect(page.locator('.fp-stat-card').first().locator('.fp-stat-num')).toHaveText('0');

	// 2. Seed a 2-day gap with 1 freeze + 499 review logs + 1 due card -> completing the 500th review
	// consumes the freeze (preserving streak 5 -> 6) AND triggers real FSRS WASM Worker training.
	const twoDaysAgo = localDayKey(-2);
	await page.evaluate(async (lastDate) => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath', 2);
			req.onerror = () => reject(req.error);
			req.onsuccess = () => resolve(req.result);
		});
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction('streak', 'readwrite');
			tx.objectStore('streak').put({
				id: 'streak',
				currentStreak: 5,
				longestStreak: 5,
				lastActiveDate: lastDate,
				freezesAvailable: 1,
				freezesUsed: 0
			});
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onerror = () => reject(tx.error);
		});
	}, twoDaysAgo);

	await seedReviewHistoryForOptimizer(page, 499, cardIds);

	await page.goto('/review');
	await reviewUntilDone(page);
	await expect(page.getByTestId('review-done')).toBeVisible();

	// Verify freeze was consumed and streak preserved (5 -> 6).
	const afterReview = await readFullIdbState(page);
	expect(afterReview.streak[0]?.currentStreak).toBe(6);
	expect(afterReview.streak[0]?.freezesAvailable).toBe(0);
	expect(afterReview.streak[0]?.freezesUsed).toBe(1);
	expect(afterReview.reviewLog.length).toBeGreaterThanOrEqual(500);

	// Poll real IDB until the background FSRS WASM Worker persists 21 personalized weights.
	await expect
		.poll(
			async () => {
				const snap = await readFullIdbState(page);
				const weights = snap.settings?.fsrsWeights;
				return Array.isArray(weights) ? weights.length : 0;
			},
			{ timeout: 45_000, intervals: [500, 1000, 2000] }
		)
		.toBe(21);

	const tunedSnap = await readFullIdbState(page);
	expect(Number(tunedSnap.settings?.fsrsOptimizedReviewCount ?? 0)).toBeGreaterThanOrEqual(500);

	// /progress displays personalized FSRS status and lets the learner reset back to defaults.
	await page.goto('/progress');
	const fsrsStatus = page.getByTestId('fsrs-status');
	await expect(fsrsStatus).toBeVisible();
	const resetBtn = page.getByTestId('fsrs-reset');
	await expect(resetBtn).toBeVisible();
	await resetBtn.click();
	await expect(resetBtn).toHaveCount(0);

	const afterReset = await readFullIdbState(page);
	expect(afterReset.settings?.fsrsWeights).toBeNull();
	expect(afterReset.settings?.fsrsOptimizedReviewCount).toBe(0);
});
