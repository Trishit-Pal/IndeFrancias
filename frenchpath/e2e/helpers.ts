import { expect, type Page } from '@playwright/test';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildCheckpointPool, gateById } from '../src/lib/assessment/checkpoint.js';
import { unitSchema, type Unit } from '../src/lib/content/schema.js';
import type { DifficultyTier } from '../src/lib/db/schema.js';
import type { Exercise } from '../src/lib/content/schema.js';
import { buildContextPrompt, type CandidateCard } from '../src/lib/srs/contextCard.js';
import { createSrsCard } from '../src/lib/srs/fsrs.js';

const repoRoot = path.join(fileURLToPath(import.meta.url), '..', '..');

function loadUnitForE2e(unitId: string): Unit {
	const match = unitId.match(/^(a1|a2|b1|b2|c1)-unit-(\d{2})$/);
	if (!match) throw new Error(`Unknown unit id: ${unitId}`);
	const filePath = path.join(repoRoot, 'src/content/packs', match[1]!, `unit-${match[2]}.json`);
	return unitSchema.parse(JSON.parse(readFileSync(filePath, 'utf8')));
}

/**
 * Default stub for asr.ts's e2e hook (see src/lib/speech/asr.ts) so generic
 * flows (completeLesson/completeCheckpoint) can get through 'speak'
 * exercises deterministically, without a real model download + WASM
 * inference. Only fills the key if a test hasn't already set its own value —
 * speak.e2e.ts registers a specific stub via its own addInitScript *before*
 * calling gotoHome, and initScripts run in registration order, so that one
 * wins and this default is a no-op for it.
 */
async function stubAsrDefault(page: Page) {
	await page.addInitScript(() => {
		if (!localStorage.getItem('fp-e2e-stub-asr')) {
			localStorage.setItem('fp-e2e-stub-asr', JSON.stringify([{ word: 'test', conf: 1 }]));
		}
	});
}

/** Opens the home path map, completing multi-step onboarding if shown. */
export async function gotoHome(page: Page, overrides: Record<string, unknown> = {}) {
	await stubAsrDefault(page);
	await page.goto('/');
	await expect(
		page.getByTestId('onboarding-wizard').or(page.getByTestId('unit-card').first())
	).toBeVisible({ timeout: 15_000 });
	if (await page.getByTestId('onboarding-wizard').isVisible()) {
		await skipOnboardingViaIdb(page, overrides);
		await page.reload();
	}
	await expect(page.getByTestId('unit-card').first()).toBeVisible({ timeout: 15_000 });
}

const REVIEW_UNIT_ID = 'a1-unit-01';
/** Known choice cards, in the order a seeded queue uses them. */
const CHOICE_CONTENT_IDS = [
	'a1-greet-bonjour',
	'a1-greet-salut',
	'a1-greet-merci',
	'a1-greet-aurevoir'
] as const;
/** Known flip cards, in the order a seeded queue uses them. */
const FLIP_CONTENT_IDS = ['a1-noun-ami', 'a1-noun-amie'] as const;

/**
 * Replaces the review queue with known a1-unit-01 cards. Index 0 is the oldest due.
 * Call after gotoHome, which creates the database. Pass `due` as a Date; a string
 * does not match the due index and the queue comes back empty.
 */
export async function seedReviewQueue(page: Page, kinds: Array<'choice' | 'flip'>): Promise<void> {
	const unit = loadUnitForE2e(REVIEW_UNIT_ID);
	const candidates: CandidateCard[] = unit.cards.map((card) => ({ card, unitId: unit.id }));
	const byId = new Map(unit.cards.map((card) => [card.id, card]));

	const classify = (contentId: string): 'choice' | 'flip' | 'other' => {
		const content = byId.get(contentId);
		if (!content) throw new Error(`seedReviewQueue: ${REVIEW_UNIT_ID} has no card ${contentId}`);
		const prompt = buildContextPrompt(content, unit.id, candidates, `${unit.id}:${contentId}`);
		if (prompt === null) return 'flip';
		if (prompt.choices.length === 4) return 'choice';
		return 'other';
	};

	const requireKind = (contentId: string, expected: 'choice' | 'flip') => {
		const actual = classify(contentId);
		if (actual !== expected) {
			throw new Error(
				`seedReviewQueue: ${contentId} classifies as ${actual}, expected ${expected}`
			);
		}
	};
	for (const id of CHOICE_CONTENT_IDS) requireKind(id, 'choice');
	for (const id of FLIP_CONTENT_IDS) requireKind(id, 'flip');

	const pools = { choice: CHOICE_CONTENT_IDS, flip: FLIP_CONTENT_IDS };
	const cursor = { choice: 0, flip: 0 };
	const now = Date.now();
	const seeded = kinds.map((kind, i) => {
		const pool = pools[kind];
		// A longer request repeats these ids. It does not substitute a different card.
		const contentId = pool[cursor[kind] % pool.length];
		if (!contentId) throw new Error(`seedReviewQueue: no known ${kind} cards`);
		cursor[kind] += 1;
		const card = createSrsCard({
			cardId: `${REVIEW_UNIT_ID}:${contentId}`,
			contentId,
			cefrLevel: 'A1',
			skill: 'reading'
		});
		if (card.stability >= 21) {
			throw new Error(`seedReviewQueue: new-card stability ${card.stability} is not below 21`);
		}
		// Index 0 subtracts the most, so it is the oldest due and sorts first.
		card.due = new Date(now - (kinds.length - i) * 86_400_000);
		const { last_review: lastReview, ...rest } = card;
		return lastReview === undefined ? rest : card;
	});
	// cardId is the store key. A repeated id keeps its first, oldest due.
	const seen = new Set<string>();
	const records = seeded.filter((card) => {
		if (seen.has(card.cardId)) return false;
		seen.add(card.cardId);
		return true;
	});

	await page.evaluate(async (cards) => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open('frenchpath', 2);
			request.onerror = () => reject(request.error);
			request.onsuccess = () => resolve(request.result);
		});
		try {
			if (!db.objectStoreNames.contains('srsCards')) {
				throw new Error('seedReviewQueue: srsCards is missing; call gotoHome first');
			}
			await new Promise<void>((resolve, reject) => {
				const tx = db.transaction('srsCards', 'readwrite');
				const store = tx.objectStore('srsCards');
				store.clear();
				for (const card of cards) store.put(card);
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
				tx.onabort = () => reject(tx.error);
			});
		} finally {
			db.close();
		}
	}, records);
}

/** Seed onboarded settings for stable E2E (UI wizard tested separately). */
export async function skipOnboardingViaIdb(page: Page, overrides: Record<string, unknown> = {}) {
	await page.evaluate(async (overrides) => {
		const settings = {
			uiLanguage: 'en',
			targetRetention: 0.9,
			dailyGoalXp: 50,
			ttsVoice: null,
			audioSpeed: 1,
			theme: 'system',
			reduceMotion: true,
			persistGranted: false,
			onboarded: true,
			nativeLanguage: 'hi',
			learningGoal: 'general',
			targetExamDate: null,
			dailyGoalPreset: 'regular',
			showFrenchTips: true,
			celebrationLevel: 'minimal',
			syncEnabled: false,
			revisionNotifications: false,
			difficultyTier: 'easy',
			...overrides
		};

		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath', 2);
			req.onerror = () => reject(req.error);
			req.onupgradeneeded = () => {
				const database = req.result;
				if (!database.objectStoreNames.contains('settings')) database.createObjectStore('settings');
				if (!database.objectStoreNames.contains('progress')) {
					database.createObjectStore('progress', { keyPath: 'lessonId' });
				}
				if (!database.objectStoreNames.contains('assessments')) {
					database.createObjectStore('assessments', { keyPath: 'assessmentId' });
				}
			};
			req.onsuccess = () => resolve(req.result);
		});

		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction('settings', 'readwrite');
			tx.objectStore('settings').put(settings, 'app');
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onerror = () => reject(tx.error);
		});
	}, overrides);

	await page.waitForFunction(async () => {
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('frenchpath', 2);
			req.onerror = () => reject(req.error);
			req.onsuccess = () => resolve(req.result);
		});
		const onboarded = await new Promise<boolean>((resolve, reject) => {
			const tx = db.transaction('settings', 'readonly');
			const get = tx.objectStore('settings').get('app');
			get.onsuccess = () => {
				db.close();
				resolve(get.result?.onboarded === true);
			};
			get.onerror = () => reject(get.error);
		});
		return onboarded;
	});
}

/** Drive the v2+ onboarding wizard through all steps, optionally picking a native language. */
export async function completeOnboarding(page: Page, nativeLanguage?: string) {
	const wizard = page.getByTestId('onboarding-wizard');
	const cont = () => wizard.getByRole('button', { name: /^Continue$|^आगे$/ });

	await cont().click();
	await expect(wizard.getByTestId('native-lang-hi')).toBeVisible();
	if (nativeLanguage) await wizard.getByTestId(`native-lang-${nativeLanguage}`).click();
	await cont().click();
	await expect(wizard.getByTestId('goal-general')).toBeVisible();
	await cont().click();
	await expect(wizard.getByTestId('tier-regular')).toBeVisible();
	await wizard.getByTestId('tier-regular').click();
	await cont().click();
	await expect(wizard.getByTestId('preset-regular')).toBeVisible();
	await wizard.getByTestId('preset-regular').click();
	await cont().click();
	await expect(wizard.getByText(/Your data stays yours|आपका डेटा/i)).toBeVisible();
	await cont().click();
	await expect(wizard.getByTestId('onboarding-start')).toBeVisible();
	await wizard.getByTestId('onboarding-start').click();
	await expect(page.getByTestId('onboarding-wizard')).not.toBeVisible({ timeout: 15_000 });
	// The wizard hands off straight into lesson 1 (intro screen).
	await expect(page.getByTestId('start-lesson')).toBeVisible({ timeout: 15_000 });
}

/**
 * Answers each exercise in turn until the lesson summary appears.
 * Correctness doesn't matter for flow — cards are seeded regardless.
 */
export async function completeLesson(page: Page) {
	const summary = page.getByTestId('summary');
	const check = page.getByTestId('check');
	const bridgeContinue = page.getByTestId('bridge-quiz-continue');
	await expect(check.or(summary).or(bridgeContinue).first()).toBeVisible();

	while (!(await summary.isVisible().catch(() => false))) {
		if (await bridgeContinue.isVisible().catch(() => false)) {
			await passBridgeQuiz(page);
			continue;
		}

		await answerAnyExercise(page);

		await expect(check).toBeEnabled();
		await check.click();
		await page.getByTestId('continue').click();

		const confidence = page.getByTestId('confidence-pulse');
		if (await confidence.isVisible().catch(() => false)) {
			await page.getByTestId('confidence-ok').click();
		}

		await expect(check.or(summary).or(bridgeContinue).first()).toBeVisible();
	}

	const dismiss = page.getByTestId('celebration-skip');
	if (await dismiss.isVisible().catch(() => false)) {
		await dismiss.click();
	}
}

/** Picks bridge-quiz options until Continue enables, then continues. */
export async function passBridgeQuiz(page: Page) {
	const bridgeContinue = page.getByTestId('bridge-quiz-continue');
	const options = page.getByTestId('bridge-quiz-option');
	const count = await options.count();
	for (let i = 0; i < count; i++) {
		await options.nth(i).click();
		if (await bridgeContinue.isEnabled().catch(() => false)) break;
	}
	await bridgeContinue.click();
}

/** Gives the current lesson exercise some answer (right or wrong), enabling Check. */
export async function answerAnyExercise(page: Page) {
	const cloze = page.locator('[data-testid="cloze-input"]:enabled');
	const text = page.locator('[data-testid="text-answer"]:enabled');
	const selects = page.locator('[data-testid="matching-select"]:enabled');
	const mcq = page.locator('[data-testid="mcq-option"]:enabled');
	const reorderWord = page.locator('[data-testid="reorder-word"]:enabled');
	const genderOption = page.locator('[data-testid="gender-option"]:enabled');
	const speakRecord = page.locator('[data-testid="speak-record"]:enabled');

	await expect(
		cloze.or(text).or(selects).or(mcq).or(reorderWord).or(genderOption).or(speakRecord).first()
	).toBeVisible();

	if (await cloze.count()) {
		await cloze.fill('bonjour');
	} else if (await text.count()) {
		await text.fill('test');
	} else if (await selects.count()) {
		const count = await selects.count();
		for (let s = 0; s < count; s++) await selects.nth(s).selectOption({ index: 1 });
	} else if (await reorderWord.count()) {
		while ((await reorderWord.count()) > 0) await reorderWord.first().click();
	} else if (await genderOption.count()) {
		await genderOption.first().click();
	} else if (await speakRecord.count()) {
		await recordAndStop(page);
	} else {
		await mcq.first().click();
	}
}

/** Grades every due review card (context card or flip card) until the done screen. */
export async function reviewUntilDone(page: Page) {
	const done = page.getByTestId('review-done');
	const ctx = page.getByTestId('context-card');
	const reveal = page.getByTestId('reveal');
	const gotItBtn = page.getByTestId('leech-got-it');
	await expect(ctx.or(reveal).or(done).or(gotItBtn).first()).toBeVisible();
	while (!(await done.isVisible().catch(() => false))) {
		if (await gotItBtn.isVisible().catch(() => false)) {
			await gotItBtn.click();
			await expect(gotItBtn).toBeHidden();
			continue;
		}
		if (await ctx.isVisible().catch(() => false)) {
			const typeInstead = page.getByTestId('speak-type-instead');
			if (await typeInstead.isVisible().catch(() => false)) await typeInstead.click();
			const recall = page.getByTestId('recall-input');
			if (await recall.isVisible().catch(() => false)) {
				await recall.fill('x');
				await page.getByTestId('recall-check').click();
				await page.getByTestId('continue').click();
				await expect(page.getByTestId('continue')).toBeHidden();
				await expect(ctx.or(reveal).or(done).or(gotItBtn).first()).toBeVisible();
				continue;
			}
			const choices = page.getByTestId('context-choice');
			await choices.first().click();
			for (let i = 0; i < (await choices.count()); i++) {
				await expect(choices.nth(i)).toBeDisabled();
			}
			await page.getByTestId('continue').click();
			// grading is async: wait for the answered card to be replaced
			await expect(page.getByTestId('continue')).toBeHidden();
		} else {
			await reveal.click();
			await page.locator('[data-grade="good"]').click();
		}
		await expect(ctx.or(reveal).or(done).or(gotItBtn).first()).toBeVisible();
	}
}

/** Click the speak-record toggle to start, wait for it to actually start
 * (avoids racing the async getUserMedia() call), then click again to stop
 * and trigger the stubbed transcription. */
async function recordAndStop(page: Page) {
	const recordBtn = page.getByTestId('speak-record');
	await recordBtn.click();
	await expect(recordBtn).toHaveAttribute('aria-pressed', 'true');
	await recordBtn.click();
}

/** Dismiss gloss popover if open. */
async function dismissGlossPopover(page: Page) {
	for (let i = 0; i < 3; i++) {
		await page.keyboard.press('Escape');
		const backdrop = page.locator('.fixed.inset-0.z-40');
		if ((await backdrop.count()) === 0) break;
		await backdrop
			.first()
			.click({ force: true, timeout: 500 })
			.catch(() => {});
	}
}

/** Apply the canonical answer for a known exercise (checkpoint E2E). */
async function applyExerciseAnswer(page: Page, ex: Exercise) {
	await dismissGlossPopover(page);

	switch (ex.type) {
		case 'mcq':
			// Options are shown in a shuffled order; data-option-index is the authored index.
			await page
				.locator(`[data-testid="mcq-option"][data-option-index="${ex.answerIndex}"]`)
				.click({ force: true });
			break;
		case 'gender': {
			const art =
				ex.answer === 'feminine'
					? ex.articleStyle === 'definite'
						? 'la'
						: 'une'
					: ex.articleStyle === 'definite'
						? 'le'
						: 'un';
			await page
				.locator('[data-testid="gender-option"]')
				.filter({ hasText: new RegExp(`^${art} `) })
				.first()
				.click({ force: true });
			break;
		}
		case 'cloze':
			await page.locator('[data-testid="cloze-input"]').fill(ex.answer);
			break;
		case 'dictation':
			await page.getByTestId('dictation-play').click();
			await page.locator('[data-testid="text-answer"]').fill(ex.answer);
			break;
		case 'translation':
		case 'conjugation':
		case 'listening':
			await page.locator('[data-testid="text-answer"]').fill(ex.answer);
			break;
		case 'reorder':
			for (const word of ex.words) {
				await page
					.locator('[data-testid="reorder-word"]')
					.filter({ hasText: word })
					.first()
					.click();
			}
			break;
		case 'matching': {
			const selects = page.locator('[data-testid="matching-select"]');
			for (let i = 0; i < ex.pairs.length; i++) {
				await selects.nth(i).selectOption({ value: ex.pairs[i]!.right });
			}
			break;
		}
		case 'reading':
			for (let q = 0; q < ex.questions.length; q++) {
				await page
					.getByTestId('reading-question')
					.nth(q)
					.locator(
						`[data-testid="reading-option"][data-option-index="${ex.questions[q]!.answerIndex}"]`
					)
					.click();
			}
			break;
		case 'productive': {
			const boxes = page.locator('input[type="checkbox"]');
			const count = await boxes.count();
			for (let i = 0; i < Math.min(count, ex.minChecks); i++) {
				await boxes.nth(i).check();
			}
			break;
		}
		case 'speak':
			await recordAndStop(page);
			break;
	}
}

/** Starts a checkpoint and answers (without checking) its first exercise: an attempt in progress. */
export async function beginCheckpoint(page: Page, gateId = 'g1', tier: DifficultyTier = 'easy') {
	const gate = gateById(gateId);
	if (!gate) throw new Error(`Unknown gate: ${gateId}`);
	const [first] = buildCheckpointPool(gate.unitIds.map(loadUnitForE2e), tier, gateId);
	await page.getByTestId('checkpoint-start').click();
	await applyExerciseAnswer(page, first);
	await dismissGlossPopover(page);
}

/** Answers checkpoint exercises until the result screen appears. */
export async function completeCheckpoint(page: Page, gateId = 'g1', tier: DifficultyTier = 'easy') {
	const gate = gateById(gateId);
	if (!gate) throw new Error(`Unknown gate: ${gateId}`);

	const units = gate.unitIds.map((id) => loadUnitForE2e(id));
	const exercises = buildCheckpointPool(units, tier, gateId);

	await page.getByTestId('checkpoint-start').click();
	const result = page.getByText(/Checkpoint passed|Not yet/);
	const check = page.getByTestId('checkpoint-check');

	for (const ex of exercises) {
		await expect(check.or(result).first()).toBeVisible();
		if (await result.isVisible().catch(() => false)) break;

		await applyExerciseAnswer(page, ex);
		await dismissGlossPopover(page);
		await expect(check).toBeEnabled();
		await check.click({ force: true });
		const cont = page.getByTestId('checkpoint-continue');
		await expect(cont).toBeVisible();
		await cont.click();
	}

	await expect(result).toBeVisible();

	const dismiss = page.getByTestId('celebration-skip');
	if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
}

/** Export backup JSON via settings UI and return parsed content. */
export async function exportBackupViaSettings(page: Page): Promise<string> {
	await page.goto('/settings');
	const downloadPromise = page.waitForEvent('download');
	await page.getByTestId('backup-export').click();
	const download = await downloadPromise;
	const filePath = await download.path();
	if (!filePath) throw new Error('Download path missing');
	return await import('node:fs/promises').then((fs) => fs.readFile(filePath, 'utf8'));
}

/** Import a backup file through the settings file picker. */
export async function importBackupFile(page: Page, json: string, confirm = true) {
	if (!page.url().includes('/settings')) {
		await page.goto('/settings');
	}
	const fileInput = page.getByTestId('backup-file-input');
	await fileInput.setInputFiles({
		name: 'backup.json',
		mimeType: 'application/json',
		buffer: Buffer.from(json)
	});
	if (confirm) {
		await expect(page.getByTestId('import-preview')).toBeVisible();
		await confirmRestoreAndReload(page);
	}
}

/** Confirms the open restore preview; the app never reloads on its own, the learner taps Reload. */
export async function confirmRestoreAndReload(page: Page) {
	await page.getByTestId('import-confirm').click();
	await expect(page.getByTestId('restore-complete')).toBeVisible({ timeout: 15_000 });
	await Promise.all([page.waitForEvent('load'), page.getByTestId('restore-reload').click()]);
}

/**
 * On /review, answers context cards until a flip card (Show answer + grade buttons)
 * is on screen. Returns false if the queue ends first, or a card can't be answered
 * here (speak mode).
 */
export async function reachFlipCard(page: Page): Promise<boolean> {
	const reveal = page.getByTestId('reveal');
	const ctx = page.getByTestId('context-card');
	const cont = page.getByTestId('continue');
	const gotIt = page.getByTestId('leech-got-it');
	const visible = (testId: string) =>
		page
			.getByTestId(testId)
			.isVisible()
			.catch(() => false);
	await expect(reveal.or(ctx).first()).toBeVisible({ timeout: 15_000 });
	for (let i = 0; i < 20 && !(await visible('reveal')); i++) {
		if (await visible('review-done')) return false;
		if (await visible('context-card')) {
			// An answered card keeps its (now disabled) choices on screen until Continue,
			// so only ever click enabled controls, then wait for Continue and the card swap.
			const choice = page.locator('[data-testid="context-choice"]:enabled').first();
			const recall = page.locator('[data-testid="recall-input"]:enabled');
			if (!(await visible('continue'))) {
				if (await choice.isVisible().catch(() => false)) await choice.click();
				else if (await recall.isVisible().catch(() => false)) {
					await recall.fill('x');
					await page.getByTestId('recall-check').click();
				} else return false;
			}
			await cont.click();
			await expect(cont).toBeHidden();
		}
		if (await visible('leech-got-it')) await gotIt.click();
	}
	return visible('reveal');
}

export function fixturePath(name: string): string {
	return path.join(import.meta.dirname, 'fixtures', name);
}
