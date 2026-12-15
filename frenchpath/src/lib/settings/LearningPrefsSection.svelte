<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		settingsRepo,
		type DailyGoalPreset,
		type DifficultyTier,
		type LearningGoal,
		type NativeLanguage,
		type Settings
	} from '$lib/db';
	import { NATIVE_LANGUAGES, NATIVE_LANGUAGE_LABELS } from '$lib/profile/types';
	import { goalLabel } from '$lib/profile/goalCopy';
	import { revisionNotificationBody, showLocalNotification } from '$lib/pwa/revisionNotify';
	import { resetFsrsWeights } from '$lib/srs/optimizer';
	import * as m from '$lib/paraglide/messages';

	let {
		settings,
		onUpdate,
		onRefreshSettings,
		onMessage
	}: {
		settings: Settings;
		onUpdate: (patch: Partial<Settings>) => Promise<void>;
		onRefreshSettings: () => Promise<void>;
		onMessage: (text: string) => void;
	} = $props();

	const learningGoals: LearningGoal[] = [
		'general',
		'travel',
		'delf_a2',
		'work',
		'heritage',
		'delf_b2'
	];

	const tierOptions: { value: DifficultyTier; label: () => string }[] = [
		{ value: 'easy', label: m.settings_tier_easy },
		{ value: 'regular', label: m.settings_tier_regular },
		{ value: 'hard', label: m.settings_tier_hard }
	];

	const retentionOptions: { value: number; label: () => string }[] = [
		{ value: 0.8, label: m.settings_retention_80 },
		{ value: 0.85, label: m.settings_retention_85 },
		{ value: 0.9, label: m.settings_retention_90 },
		{ value: 0.95, label: m.settings_retention_95 }
	];

	const goalOptions = [10, 20, 30, 50, 100];
	let resettingFsrs = $state(false);

	function presetForGoalXp(xp: number): DailyGoalPreset {
		if (xp <= 20) return 'casual';
		if (xp <= 50) return 'regular';
		return 'intense';
	}

	async function handleResetFsrs() {
		if (resettingFsrs) return;
		resettingFsrs = true;
		try {
			await resetFsrsWeights();
			await onRefreshSettings();
		} catch {
			onMessage(m.save_failed_banner());
		} finally {
			resettingFsrs = false;
		}
	}

	async function toggleRevisionNotifications(enabled: boolean) {
		if (enabled && typeof Notification !== 'undefined' && Notification.permission === 'default') {
			const permission = await Notification.requestPermission();
			if (permission !== 'granted') {
				onMessage(m.settings_notif_denied_hint());
				return;
			}
		}
		await onUpdate({ revisionNotifications: enabled });
	}

	async function sendTestNotification() {
		if (typeof Notification === 'undefined') {
			onMessage(m.settings_notif_unsupported());
			return;
		}
		if (Notification.permission === 'default') {
			const permission = await Notification.requestPermission();
			if (permission !== 'granted') {
				onMessage(m.settings_notif_denied());
				return;
			}
		}
		if (Notification.permission !== 'granted') {
			onMessage(m.settings_notif_enable_first());
			return;
		}
		const shown = await showLocalNotification(m.revision_notify_title(), {
			body: revisionNotificationBody(3),
			tag: 'frenchpath-revision-test'
		});
		onMessage(shown ? m.settings_test_notification_sent() : m.settings_notif_unsupported());
	}

	async function rerunSetupTour() {
		try {
			await settingsRepo.saveSettings({ onboarded: false });
			try {
				localStorage.removeItem('fp-onb-done');
			} catch {
				// Ignore restricted storage.
			}
			await goto(resolve('/'));
		} catch {
			onMessage(m.save_failed_banner());
		}
	}
</script>

<section id="learning" class="surface-card fp-anchor-section p-5" data-testid="my-learning-section">
	<h2 class="fp-serif text-lg font-semibold text-balance text-foreground">
		{m.settings_my_learning()}
	</h2>

	<div class="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]">
		<div class="min-w-0">
			<label class="block text-sm text-muted" for="native-language">
				{m.settings_native_language()}
			</label>
			<select
				id="native-language"
				class="field-input mt-1"
				value={settings.nativeLanguage}
				onchange={(e) => onUpdate({ nativeLanguage: e.currentTarget.value as NativeLanguage })}
				data-testid="native-language-select"
			>
				{#each NATIVE_LANGUAGES as lang (lang)}
					<option value={lang}>{NATIVE_LANGUAGE_LABELS[lang]}</option>
				{/each}
			</select>
		</div>

		<div>
			<label class="block text-sm text-muted" for="learning-goal">
				{m.settings_learning_goal()}
			</label>
			<select
				id="learning-goal"
				class="field-input mt-1"
				value={settings.learningGoal}
				onchange={(e) => onUpdate({ learningGoal: e.currentTarget.value as LearningGoal })}
				data-testid="learning-goal-select"
			>
				{#each learningGoals as value (value)}
					<option {value}>{goalLabel(value)}</option>
				{/each}
			</select>
		</div>

		<div>
			<label class="block text-sm text-muted" for="exam-date-setting">
				{m.settings_exam_date()}
			</label>
			<input
				id="exam-date-setting"
				type="date"
				class="field-input mt-1"
				value={settings.targetExamDate ?? ''}
				onchange={(e) => onUpdate({ targetExamDate: e.currentTarget.value || null })}
				data-testid="exam-date-setting"
			/>
		</div>

		<div>
			<label class="block text-sm text-muted" for="goal">
				{m.settings_daily_goal_label()}
			</label>
			<select
				id="goal"
				class="field-input mt-1"
				value={settings.dailyGoalXp}
				onchange={(e) => {
					const xp = Number(e.currentTarget.value);
					void onUpdate({ dailyGoalXp: xp, dailyGoalPreset: presetForGoalXp(xp) });
				}}
				data-testid="goal-select"
			>
				{#each goalOptions as goal (goal)}
					<option value={goal}>{m.settings_goal_xp({ xp: goal })}</option>
				{/each}
			</select>
		</div>

		<div>
			<label class="block text-sm text-muted" for="difficulty-tier">
				{m.onb_difficulty_title()}
			</label>
			<select
				id="difficulty-tier"
				class="field-input mt-1"
				value={settings.difficultyTier}
				onchange={(e) => onUpdate({ difficultyTier: e.currentTarget.value as DifficultyTier })}
				data-testid="difficulty-tier-select"
			>
				{#each tierOptions as opt (opt.value)}
					<option value={opt.value}>{opt.label()}</option>
				{/each}
			</select>
			<p class="mt-1 text-xs text-muted">{m.settings_difficulty_hint()}</p>
		</div>

		<div>
			<label class="block text-sm text-muted" for="retention">
				{m.settings_retention_label()}
			</label>
			<select
				id="retention"
				class="field-input mt-1"
				value={settings.targetRetention}
				onchange={(e) => onUpdate({ targetRetention: Number(e.currentTarget.value) })}
				data-testid="retention-select"
			>
				{#each retentionOptions as opt (opt.value)}
					<option value={opt.value}>{opt.label()}</option>
				{/each}
			</select>
			{#if settings.fsrsWeights}
				<button
					type="button"
					class="btn-secondary mt-2 text-xs"
					disabled={resettingFsrs}
					onclick={() => void handleResetFsrs()}
				>
					{m.fsrs_reset_defaults()}
				</button>
			{/if}
		</div>
	</div>

	<div class="mt-4 divide-y divide-border border-t border-border pt-2">
		<label class="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-1">
			<span class="text-sm text-foreground">{m.settings_french_tips()}</span>
			<input
				type="checkbox"
				class="h-5 w-5 accent-primary"
				checked={settings.showFrenchTips}
				onchange={(e) => onUpdate({ showFrenchTips: e.currentTarget.checked })}
			/>
		</label>

		<label class="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-1">
			<span class="text-sm text-foreground">{m.settings_revision_reminders()}</span>
			<input
				type="checkbox"
				class="h-5 w-5 accent-primary"
				checked={settings.revisionNotifications}
				onchange={(e) => void toggleRevisionNotifications(e.currentTarget.checked)}
				data-testid="revision-notifications"
			/>
		</label>
	</div>

	<div class="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
		<div>
			<p class="text-sm font-medium text-foreground">{m.settings_placement_label()}</p>
			<p class="text-xs text-muted" data-testid="settings-placement-status">
				{settings.placedLevel
					? m.settings_placement_placed({ level: settings.placedLevel })
					: m.settings_placement_beginner()}
			</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<a
				href={resolve('/placement')}
				class="btn-secondary text-sm"
				data-testid="settings-placement-link"
			>
				{settings.placedLevel ? m.settings_placement_retake() : m.settings_placement_take()}
			</a>
			{#if settings.placedLevel}
				<button
					type="button"
					class="btn-secondary text-sm"
					onclick={() => void onUpdate({ placedLevel: undefined })}
					data-testid="settings-placement-reset"
				>
					{m.settings_placement_reset()}
				</button>
			{/if}
		</div>
	</div>

	<div class="mt-4 flex flex-wrap gap-2">
		<button
			type="button"
			class="btn-secondary text-sm"
			data-testid="test-notification"
			onclick={sendTestNotification}
		>
			{m.settings_test_notification()}
		</button>
		<button
			type="button"
			class="btn-secondary text-sm"
			onclick={rerunSetupTour}
			data-testid="rerun-onboarding"
		>
			{m.settings_rerun_onboarding()}
		</button>
	</div>
</section>
