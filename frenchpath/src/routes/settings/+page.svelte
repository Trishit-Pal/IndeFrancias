<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		settingsRepo,
		resetDatabase,
		DatabaseBlockedError,
		type Settings,
		type Theme,
		type UiLanguage,
		type NativeLanguage,
		type LearningGoal,
		type DailyGoalPreset,
		type CelebrationLevel,
		type DifficultyTier
	} from '$lib/db';
	import { NATIVE_LANGUAGES, NATIVE_LANGUAGE_LABELS, uiLanguageLabel } from '$lib/profile/types';
	import { LANGUAGES, UI_LANGUAGES } from '$lib/i18n/languages';
	import { goalLabel } from '$lib/profile/goalCopy';
	import {
		exportBackup,
		importBackup,
		previewBackup,
		hasDataToLose,
		MAX_BACKUP_BYTES,
		type BackupPreview
	} from '$lib/pwa/backup';
	import {
		exportSyncFile,
		previewSyncMerge,
		importSyncMerge,
		MAX_SYNC_BYTES
	} from '$lib/sync/mergeFile';
	import { dataFileMessage } from '$lib/pwa/dataFileMessage';
	import type { MergeSummary } from '$lib/pwa/merge';
	import { ensurePersistence, isPersisted, migrateLegacyLastExport } from '$lib/pwa/persist';
	import { isNativePlatform } from '$lib/platform';
	import { exportBackupNative } from '$lib/platform/backup';
	import { applyTheme, isDarkTheme } from '$lib/theme/apply';
	import { syncNativeStatusBar } from '$lib/platform/shell';
	import {
		configureTts,
		listFrenchVoices,
		speakFrench,
		ttsAvailable,
		voicesReady
	} from '$lib/audio/tts';
	import { revisionNotificationBody, showLocalNotification } from '$lib/pwa/revisionNotify';
	import { wipeLocalData, completeBlockedReset } from '$lib/pwa/wipeLocalData';
	import { checkForUpdate, type UpdateInfo } from '$lib/platform/updates';
	import pkg from '../../../package.json';
	import Modal from '$lib/components/Modal.svelte';
	import InfoBanner from '$lib/components/InfoBanner.svelte';
	import AboutSection from '$lib/components/AboutSection.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';
	import { getLocale, setLocale } from '$lib/paraglide/runtime';

	const REVOKE_URL_DELAY_MS = 10_000;
	const MIN_SYNC_PASSPHRASE_LENGTH = 8;

	let settings = $state<Settings | null>(null);
	let loadError = $state(false);
	let audioSpeedDraft = $state(1);
	let persisted = $state(false);
	let message = $state('');
	let confirmingReset = $state(false);
	let importPreview = $state<BackupPreview | null>(null);
	let pendingImportJson = $state('');
	let importing = $state(false);
	let safetyCopyFailed = $state(false);
	let restoreDone = $state(false);
	let syncPassphrase = $state('');
	let showPassphrase = $state(false);
	let syncPreview = $state<MergeSummary | null>(null);
	let pendingSyncJson = $state('');
	let syncImporting = $state(false);
	let syncSafetyCopyFailed = $state(false);
	let syncDone = $state(false);
	let updateChecking = $state(false);
	let updateResult = $state<UpdateInfo | null>(null);
	let updateStatus = $state('');
	let previewingVoice = $state(false);

	const languages = UI_LANGUAGES;
	const canSpeak = ttsAvailable();

	const learningGoals: LearningGoal[] = [
		'general',
		'travel',
		'delf_a2',
		'work',
		'heritage',
		'delf_b2'
	];

	function presetForGoalXp(xp: number): DailyGoalPreset {
		if (xp <= 20) return 'casual';
		if (xp <= 50) return 'regular';
		return 'intense';
	}

	const tierOptions: { value: DifficultyTier; label: () => string }[] = [
		{ value: 'easy', label: m.settings_tier_easy },
		{ value: 'regular', label: m.settings_tier_regular },
		{ value: 'hard', label: m.settings_tier_hard }
	];

	let frenchVoices = $state<{ uri: string; label: string }[]>([]);

	const themeOptions: { value: Theme; label: () => string }[] = [
		{ value: 'system', label: m.settings_theme_system },
		{ value: 'light', label: m.settings_theme_light },
		{ value: 'dark', label: m.settings_theme_dark }
	];

	const currentLocale = getLocale() as UiLanguage;
	const localeTag = LANGUAGES[currentLocale].htmlLang;

	async function changeLanguage(event: Event) {
		const value = (event.currentTarget as HTMLSelectElement).value as UiLanguage;
		try {
			await settingsRepo.saveSettings({ uiLanguage: value });
			setLocale(value);
		} catch {
			message = m.save_failed_banner();
		}
	}

	async function loadSettingsPage() {
		loadError = false;
		try {
			settings = await migrateLegacyLastExport(await settingsRepo.getSettings());
			audioSpeedDraft = settings.audioSpeed;
			persisted = await isPersisted();
			const voices = await voicesReady();
			frenchVoices = listFrenchVoices(voices).map((v) => ({
				uri: v.voiceURI,
				label: `${v.name} (${v.lang})`
			}));
		} catch {
			loadError = true;
		}
	}

	onMount(() => {
		void loadSettingsPage();
	});

	async function update(patch: Partial<Settings>) {
		try {
			settings = await settingsRepo.saveSettings(patch);
			audioSpeedDraft = settings.audioSpeed;
			document.documentElement.classList.toggle('reduce-motion', settings.reduceMotion);
			if (patch.theme !== undefined) {
				applyTheme(settings.theme);
				if (isNativePlatform()) void syncNativeStatusBar(isDarkTheme(settings.theme));
			}
			if (patch.ttsVoice !== undefined || patch.audioSpeed !== undefined) {
				configureTts(settings.ttsVoice, settings.audioSpeed);
			}
		} catch {
			message = m.save_failed_banner();
		}
	}

	function previewVoice() {
		if (!canSpeak) return;
		previewingVoice = true;
		speakFrench('Bonjour, ravi de vous rencontrer !', {
			onEnd: () => (previewingVoice = false)
		});
	}

	async function toggleRevisionNotifications(enabled: boolean) {
		if (enabled && typeof Notification !== 'undefined' && Notification.permission === 'default') {
			const permission = await Notification.requestPermission();
			if (permission !== 'granted') {
				message = m.settings_notif_denied_hint();
				return;
			}
		}
		await update({ revisionNotifications: enabled });
	}

	async function sendTestNotification() {
		if (typeof Notification === 'undefined') {
			message = m.settings_notif_unsupported();
			return;
		}
		if (Notification.permission === 'default') {
			const permission = await Notification.requestPermission();
			if (permission !== 'granted') {
				message = m.settings_notif_denied();
				return;
			}
		}
		if (Notification.permission !== 'granted') {
			message = m.settings_notif_enable_first();
			return;
		}
		const shown = await showLocalNotification(m.revision_notify_title(), {
			body: revisionNotificationBody(3),
			tag: 'frenchpath-revision-test'
		});
		message = shown ? m.settings_test_notification_sent() : m.settings_notif_unsupported();
	}

	async function requestPersist() {
		persisted = await ensurePersistence();
		message = persisted ? m.settings_persist_granted() : m.settings_persist_denied();
	}

	// Revoking synchronously after click() cancels the download on Safari.
	function saveViaBrowser(json: string, filename: string) {
		const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
		const link = document.createElement('a');
		link.href = url;
		link.download = filename;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), REVOKE_URL_DELAY_MS);
	}

	/**
	 * Resolves true when the backup was handed off. A safety copy (taken before a
	 * restore) is not a learner-initiated backup: it neither records `lastExportAt`
	 * nor shows its own messages; the restore dialog reports failure instead.
	 */
	async function download(isSafetyCopy = false): Promise<boolean> {
		try {
			const json = await exportBackup();
			const filename = `frenchpath-backup-${new Date().toISOString().slice(0, 10)}.json`;
			if (isNativePlatform()) {
				await exportBackupNative(json, filename);
			} else {
				saveViaBrowser(json, filename);
			}
			if (!isSafetyCopy) {
				settings = await settingsRepo.saveSettings({ lastExportAt: new Date().toISOString() });
				message = m.settings_backup_downloaded();
			}
			return true;
		} catch (error) {
			// Surface native (share/filesystem) or web failures instead of
			// throwing unhandled — backup is the only data-recovery path.
			if (!isSafetyCopy) {
				message = dataFileMessage(error, m.settings_backup_export_failed());
			}
			return false;
		}
	}

	async function onFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		restoreDone = false;
		if (file.size > MAX_BACKUP_BYTES) {
			message = m.settings_file_too_large({ mb: Math.round(MAX_BACKUP_BYTES / 1024 / 1024) });
			return;
		}
		try {
			const json = await file.text();
			importPreview = await previewBackup(json);
			pendingImportJson = json;
		} catch (error) {
			message = dataFileMessage(error, m.settings_import_failed());
		}
	}

	async function confirmImport(skipSafetyCopy = false) {
		if (!pendingImportJson || importing) return;
		// Captured before any await: the preview is locked while importing, but the restore (which
		// replaces all local data) must only ever use exactly what the learner confirmed.
		const json = pendingImportJson;
		importing = true;
		safetyCopyFailed = false;
		try {
			// Safety copy of current progress first (only if there is something to lose);
			// if it fails, keep the preview open so the learner can retry or restore anyway.
			if (!skipSafetyCopy && (await hasDataToLose()) && !(await download(true))) {
				safetyCopyFailed = true;
				return;
			}
			await importBackup(json);
			// No auto-reload (SPEC invariant 6): unloading now would revoke the safety copy's blob URL
			// and dismiss iOS's "Download?" sheet. The learner reloads when ready.
			restoreDone = true;
		} catch (error) {
			message = dataFileMessage(error, m.settings_import_failed());
		} finally {
			importing = false;
			if (!safetyCopyFailed) clearImport();
		}
	}

	function clearImport() {
		importPreview = null;
		pendingImportJson = '';
		safetyCopyFailed = false;
	}

	async function syncExport() {
		if (syncPassphrase.length < MIN_SYNC_PASSPHRASE_LENGTH) {
			message = m.sync_passphrase_hint({ min: MIN_SYNC_PASSPHRASE_LENGTH });
			return;
		}
		try {
			const json = await exportSyncFile(syncPassphrase);
			const filename = `frenchpath-sync-${new Date().toISOString().slice(0, 10)}.fpsync`;
			if (isNativePlatform()) {
				await exportBackupNative(json, filename);
			} else {
				saveViaBrowser(json, filename);
			}
			message = m.sync_success();
		} catch (error) {
			message = dataFileMessage(error, m.settings_backup_export_failed());
		}
	}

	async function onSyncFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		syncDone = false;
		if (file.size > MAX_SYNC_BYTES) {
			message = m.settings_file_too_large({ mb: Math.round(MAX_SYNC_BYTES / 1024 / 1024) });
			return;
		}
		if (syncPassphrase.length < MIN_SYNC_PASSPHRASE_LENGTH) {
			message = m.sync_passphrase_hint({ min: MIN_SYNC_PASSPHRASE_LENGTH });
			return;
		}
		try {
			const json = await file.text();
			syncPreview = await previewSyncMerge(json, syncPassphrase);
			pendingSyncJson = json;
		} catch (error) {
			message = dataFileMessage(error, m.settings_import_failed());
		}
	}

	async function confirmSyncImport(skipSafetyCopy = false) {
		if (!pendingSyncJson || syncImporting) return;
		// Captured before any await: the preview is locked while importing, but the merge must only
		// ever use exactly what the learner confirmed.
		const json = pendingSyncJson;
		const passphrase = syncPassphrase;
		syncImporting = true;
		syncSafetyCopyFailed = false;
		try {
			// Same contract as confirmImport: copy first, and a failed copy never merges on its own.
			if (!skipSafetyCopy && (await hasDataToLose()) && !(await download(true))) {
				syncSafetyCopyFailed = true;
				return;
			}
			await importSyncMerge(json, passphrase);
			// No auto-reload, for the same reason as the backup restore (it would cancel the safety copy).
			syncDone = true;
		} catch (error) {
			message = dataFileMessage(error, m.settings_import_failed());
		} finally {
			syncImporting = false;
			if (!syncSafetyCopyFailed) cancelSyncImport();
		}
	}

	function cancelSyncImport() {
		syncPreview = null;
		pendingSyncJson = '';
		syncSafetyCopyFailed = false;
	}

	let resetPending = $state(false);
	let resetDone = $state(false);
	let mounted = true;
	$effect(() => () => {
		mounted = false;
	});

	async function reset() {
		if (resetPending) return;
		resetPending = true;
		try {
			await resetDatabase();
		} catch (error) {
			if (!(error instanceof DatabaseBlockedError)) {
				resetPending = false;
				throw error;
			}
			message = m.settings_reset_blocked();
			// The delete stays queued (the button stays disabled, so there is one handler). When the
			// other tab closes, finish the wipe; announce it only if this page is still open. Never reload.
			void completeBlockedReset(error.completed, () => {
				if (!mounted) return;
				message = '';
				resetPending = false;
				resetDone = true;
			});
			return;
		}
		await wipeLocalData();
		location.reload();
	}

	const retentionOptions: { value: number; label: () => string }[] = [
		{ value: 0.8, label: m.settings_retention_80 },
		{ value: 0.85, label: m.settings_retention_85 },
		{ value: 0.9, label: m.settings_retention_90 },
		{ value: 0.95, label: m.settings_retention_95 }
	];
	const goalOptions = [10, 20, 30, 50, 100];

	async function rerunSetupTour() {
		try {
			await settingsRepo.saveSettings({ onboarded: false });
			await goto(resolve('/'));
		} catch {
			message = m.save_failed_banner();
		}
	}

	async function runUpdateCheck() {
		updateChecking = true;
		updateResult = null;
		try {
			updateResult = await checkForUpdate(pkg.version);
			updateStatus = updateResult ? '' : m.updates_current();
		} catch {
			updateStatus = m.updates_error();
		}
		updateChecking = false;
	}
</script>

<svelte:head><title>{m.settings_title()} · FrenchPath</title></svelte:head>

<main class="page-shell">
	<h1 class="fp-display-lg text-balance text-foreground">{m.settings_title()}</h1>

	{#if settings}
		<div class="fp-jump-pills mt-4" role="group" aria-label={m.settings_title()}>
			<a class="fp-jump-pill" href="#learning">{m.settings_my_learning()}</a>
			<a class="fp-jump-pill" href="#appearance">{m.settings_section_appearance_audio()}</a>
			<a class="fp-jump-pill" href="#data">{m.settings_section_data_privacy()}</a>
			<a class="fp-jump-pill" href="#about">{m.settings_section_updates_about()}</a>
		</div>

		<div class="mt-5 space-y-6">
			<!-- Section 1: Learning, Review & Reminders -->
			<section
				id="learning"
				class="surface-card fp-anchor-section p-5"
				data-testid="my-learning-section"
			>
				<h2 class="fp-serif text-lg font-semibold text-balance text-foreground">
					{m.settings_my_learning()}
				</h2>

				<div
					class="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]"
				>
					<div class="min-w-0">
						<label class="block text-sm text-muted" for="native-language">
							{m.settings_native_language()}
						</label>
						<select
							id="native-language"
							class="field-input mt-1"
							value={settings.nativeLanguage}
							onchange={(e) => update({ nativeLanguage: e.currentTarget.value as NativeLanguage })}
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
							onchange={(e) => update({ learningGoal: e.currentTarget.value as LearningGoal })}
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
							onchange={(e) => update({ targetExamDate: e.currentTarget.value || null })}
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
								void update({ dailyGoalXp: xp, dailyGoalPreset: presetForGoalXp(xp) });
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
							onchange={(e) => update({ difficultyTier: e.currentTarget.value as DifficultyTier })}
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
							onchange={(e) => update({ targetRetention: Number(e.currentTarget.value) })}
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
								onclick={() =>
									void update({
										fsrsWeights: null,
										fsrsOptimizedAt: null,
										fsrsOptimizedReviewCount: 0
									})}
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
							onchange={(e) => update({ showFrenchTips: e.currentTarget.checked })}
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

			<!-- Section 2: Appearance, Language & Audio -->
			<section id="appearance" class="surface-card fp-anchor-section p-5" data-testid="tts-section">
				<h2 class="fp-serif text-lg font-semibold text-balance text-foreground">
					{m.settings_section_appearance_audio()}
				</h2>

				<div
					class="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]"
				>
					<div class="min-w-0">
						<label class="block text-sm text-muted" for="language">
							{m.settings_ui_language_label()}
						</label>
						<select
							id="language"
							class="field-input mt-1"
							value={currentLocale}
							onchange={changeLanguage}
							data-testid="language-select"
						>
							{#each languages as lang (lang)}
								<option value={lang}>{uiLanguageLabel(lang)}</option>
							{/each}
						</select>
					</div>

					<div>
						<label class="block text-sm text-muted" for="theme">
							{m.settings_theme()}
						</label>
						<select
							id="theme"
							class="field-input mt-1"
							value={settings.theme}
							onchange={(e) => update({ theme: e.currentTarget.value as Theme })}
							data-testid="theme-select"
						>
							{#each themeOptions as opt (opt.value)}
								<option value={opt.value}>{opt.label()}</option>
							{/each}
						</select>
					</div>

					<div>
						<label class="block text-sm text-muted" for="celebration">
							{m.settings_celebration()}
						</label>
						<select
							id="celebration"
							class="field-input mt-1"
							value={settings.celebrationLevel}
							onchange={(e) =>
								update({ celebrationLevel: e.currentTarget.value as CelebrationLevel })}
							data-testid="celebration-select"
						>
							<option value="full">{m.settings_celebration_full()}</option>
							<option value="minimal">{m.settings_celebration_minimal()}</option>
						</select>
					</div>

					<div class="flex items-end">
						<label class="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3">
							<span class="text-sm text-foreground">{m.settings_reduce_motion_label()}</span>
							<input
								type="checkbox"
								class="h-5 w-5 accent-primary"
								checked={settings.reduceMotion}
								onchange={(e) => update({ reduceMotion: e.currentTarget.checked })}
								data-testid="reduce-motion"
							/>
						</label>
					</div>
				</div>

				<div class="mt-5 border-t border-border pt-4">
					<h3 class="text-sm font-semibold text-foreground">{m.settings_tts_section()}</h3>
					<p class="mt-1 text-sm text-muted">{m.settings_tts_desc()}</p>

					<div
						class="mt-3 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))]"
					>
						<div class="min-w-0">
							<label class="block text-sm text-muted" for="tts-voice">
								{m.settings_tts_voice()}
							</label>
							<select
								id="tts-voice"
								class="field-input mt-1"
								value={settings.ttsVoice ?? ''}
								onchange={(e) => update({ ttsVoice: e.currentTarget.value || null })}
								data-testid="tts-voice-select"
							>
								<option value="">{m.settings_tts_voice_default()}</option>
								{#each frenchVoices as voice (voice.uri)}
									<option value={voice.uri}>{voice.label}</option>
								{/each}
							</select>
						</div>

						<div>
							<label class="block text-sm text-muted" for="tts-speed">
								{m.settings_tts_speed()} (<span class="fp-figure">
									{audioSpeedDraft.toFixed(2)}×
								</span>)
							</label>
							<input
								id="tts-speed"
								type="range"
								min="0.75"
								max="1.25"
								step="0.05"
								class="mt-3 w-full accent-primary"
								value={audioSpeedDraft}
								oninput={(e) => (audioSpeedDraft = Number(e.currentTarget.value))}
								onchange={(e) => void update({ audioSpeed: Number(e.currentTarget.value) })}
								data-testid="tts-speed-slider"
							/>
						</div>
					</div>

					<button
						type="button"
						class="btn-secondary mt-3 gap-2 text-sm {previewingVoice ? 'fp-tts-pulse' : ''}"
						data-testid="tts-preview"
						disabled={!canSpeak}
						onclick={previewVoice}
					>
						<Icon name="speaker" size={16} />
						{m.settings_tts_preview()}
					</button>
				</div>
			</section>

			<!-- Section 3: Data, Backup & Sync -->
			<section id="data" class="surface-card fp-anchor-section space-y-6 p-5">
				<div data-testid="sovereignty-panel">
					<h2 class="fp-serif text-lg font-semibold text-balance text-foreground">
						{m.settings_section_data_privacy()}
					</h2>
					<p class="mt-1 text-sm text-muted">{m.settings_sovereignty_desc()}</p>
					<ul class="mt-2.5 list-inside list-disc space-y-1 text-sm text-muted">
						<li>{m.settings_sovereignty_item_ondevice()}</li>
						<li>{m.settings_sovereignty_item_export()}</li>
						<li>{m.settings_sovereignty_item_sync()}</li>
					</ul>
					<p class="mt-2 text-xs text-muted">
						<a
							href={resolve('/privacy')}
							class="inline-flex min-h-11 items-center text-primary underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]"
						>
							{m.settings_sovereignty_doc()}
						</a>
					</p>
				</div>

				<div id="backup" class="fp-anchor-section border-t border-border pt-5">
					<h3 class="font-semibold text-balance text-foreground">
						{m.settings_storage_section()}
					</h3>
					<div class="fp-data-card mt-2" data-testid="data-local-notice">
						<p class="text-sm font-medium">{m.settings_storage_notice()}</p>
					</div>
					<p class="mt-2 text-sm text-muted">
						{m.settings_persisted_label()}
						<span class="font-medium text-foreground">
							{persisted ? m.settings_persisted_on() : m.settings_persisted_best_effort()}
						</span>
					</p>
					{#if settings.lastExportAt}
						<p class="mt-1 text-sm text-muted" data-testid="last-export">
							{m.settings_last_export({
								date: new Date(settings.lastExportAt).toLocaleString(localeTag)
							})}
						</p>
					{/if}
					{#if !persisted}
						<button type="button" class="btn-secondary mt-2 text-sm" onclick={requestPersist}>
							{m.settings_request_persist()}
						</button>
					{/if}
					<div class="mt-3 flex flex-wrap gap-2">
						<button
							type="button"
							class="btn-primary text-sm"
							onclick={() => download()}
							data-testid="backup-export"
						>
							{m.settings_backup_export()}
						</button>
						<label
							class="btn-secondary fp-focus-within cursor-pointer text-sm"
							data-testid="backup-import"
						>
							{m.settings_backup_import()}
							<input
								type="file"
								accept="application/json"
								class="sr-only"
								onchange={onFile}
								data-testid="backup-file-input"
							/>
						</label>
					</div>
					{#if restoreDone}
						<p class="mt-3 text-sm text-foreground" role="status" data-testid="restore-complete">
							{m.settings_restore_complete()}
						</p>
						<button
							type="button"
							class="btn-primary mt-2 text-sm"
							onclick={() => location.reload()}
							data-testid="restore-reload"
						>
							{m.settings_reset_reload()}
						</button>
					{/if}
				</div>

				<div class="border-t border-border pt-5" data-testid="sync-section">
					<h3 class="font-semibold text-balance text-foreground">{m.sync_title()}</h3>
					<p class="mt-1 text-sm text-muted">{m.sync_body()}</p>

					<label class="mt-3 block text-sm text-muted" for="sync-passphrase">
						{m.sync_passphrase_label()}
					</label>
					<div class="mt-1 flex items-center gap-2">
						<input
							id="sync-passphrase"
							type={showPassphrase ? 'text' : 'password'}
							autocomplete="off"
							spellcheck={false}
							class="field-input min-w-0 flex-1"
							bind:value={syncPassphrase}
							data-testid="sync-passphrase"
						/>
						<button
							type="button"
							class="btn-secondary shrink-0 px-3"
							data-testid="sync-passphrase-toggle"
							aria-pressed={showPassphrase}
							aria-label={showPassphrase
								? m.settings_passphrase_hide()
								: m.settings_passphrase_show()}
							onclick={() => (showPassphrase = !showPassphrase)}
						>
							<Icon name={showPassphrase ? 'eye-off' : 'eye'} size={18} />
						</button>
					</div>
					<p class="mt-1 text-xs text-muted">
						{m.sync_passphrase_hint({ min: MIN_SYNC_PASSPHRASE_LENGTH })}
					</p>

					<div class="mt-3 flex flex-wrap gap-2">
						<button
							type="button"
							class="btn-primary text-sm"
							onclick={syncExport}
							data-testid="sync-export"
						>
							{m.sync_export()}
						</button>
						<label class="btn-secondary fp-focus-within cursor-pointer text-sm">
							{m.sync_import()}
							<input
								type="file"
								accept="application/json,.fpsync"
								class="sr-only"
								onchange={onSyncFile}
								data-testid="sync-import"
							/>
						</label>
					</div>
					{#if syncDone}
						<p class="mt-3 text-sm text-foreground" role="status" data-testid="sync-complete">
							{m.sync_complete()}
						</p>
						<button
							type="button"
							class="btn-primary mt-2 text-sm"
							onclick={() => location.reload()}
							data-testid="sync-reload"
						>
							{m.settings_reset_reload()}
						</button>
					{/if}
				</div>
			</section>

			<!-- Section 4: Updates, About & Danger Zone -->
			<div id="about" class="fp-anchor-section space-y-6">
				<section class="surface-card p-5" data-testid="updates-section">
					<h2 class="fp-serif text-lg font-semibold text-balance text-foreground">
						{m.updates_title()}
					</h2>
					<label class="mt-3 flex min-h-11 cursor-pointer items-center justify-between gap-3">
						<span class="text-sm text-foreground">{m.updates_toggle_label()}</span>
						<input
							type="checkbox"
							class="h-5 w-5 accent-primary"
							checked={settings.updateCheckEnabled}
							onchange={(e) => update({ updateCheckEnabled: e.currentTarget.checked })}
							data-testid="update-check-toggle"
						/>
					</label>
					<p class="mt-2 text-xs text-muted">{m.updates_privacy_note()}</p>
					{#if settings.updateCheckEnabled}
						<button
							type="button"
							class="btn-secondary mt-3 text-sm"
							onclick={runUpdateCheck}
							disabled={updateChecking}
							data-testid="update-check-now"
						>
							{m.updates_check_now()}
						</button>
						{#if updateResult}
							<p class="mt-2 text-sm text-foreground" data-testid="updates-status">
								<!-- eslint-disable svelte/no-navigation-without-resolve -- external download URL, not an app route -->
								<a
									href={updateResult.downloadUrl}
									target="_blank"
									rel="noopener noreferrer"
									class="underline"
								>
									{m.updates_available({ version: updateResult.version })}
								</a>
								<!-- eslint-enable svelte/no-navigation-without-resolve -->
							</p>
						{:else if updateStatus}
							<p class="mt-2 text-sm text-muted" data-testid="updates-status">{updateStatus}</p>
						{/if}
					{/if}
				</section>

				<AboutSection version={pkg.version} />

				<section class="fp-danger-zone">
					<h2 class="fp-danger-title font-semibold text-balance">
						{m.settings_danger_zone()}
					</h2>
					{#if resetDone}
						<p class="fp-danger-text mt-2 text-sm" role="status" data-testid="reset-complete">
							{m.settings_reset_complete()}
						</p>
						<button
							type="button"
							class="btn-primary mt-2 text-sm"
							onclick={() => location.reload()}
							data-testid="reset-reload"
						>
							{m.settings_reset_reload()}
						</button>
					{:else if confirmingReset}
						<p class="fp-danger-text mt-2 text-sm">
							{m.settings_reset_confirm_desc()}
						</p>
						<div class="mt-2 flex flex-wrap gap-2">
							<button
								type="button"
								class="fp-danger-btn min-h-11 rounded-[12px] px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
								onclick={reset}
								disabled={resetPending}
								data-testid="reset-confirm"
							>
								{m.settings_reset_yes()}
							</button>
							<button
								type="button"
								class="btn-secondary text-sm"
								onclick={() => (confirmingReset = false)}
							>
								{m.common_cancel()}
							</button>
						</div>
					{:else if loadError}
						<InfoBanner variant="error" role="alert" class="mt-5">
							<p>{m.home_load_error()}</p>
							<button
								type="button"
								class="btn-secondary mt-3 text-sm"
								onclick={() => void loadSettingsPage()}
							>
								{m.common_retry()}
							</button>
						</InfoBanner>
					{:else}
						<button
							type="button"
							class="fp-danger-btn-outline mt-2 min-h-11 rounded-[12px] px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
							onclick={() => (confirmingReset = true)}
							data-testid="reset-progress"
						>
							{m.settings_reset_progress()}
						</button>
					{/if}
				</section>
			</div>

			<Modal
				open={!!importPreview}
				labelledby="import-preview-title"
				testid="import-preview"
				onClose={() => {
					if (!importing) clearImport();
				}}
			>
				{#if importPreview}
					<h2 id="import-preview-title" class="font-semibold text-balance text-foreground">
						{m.settings_import_preview_title()}
					</h2>
					<p class="mt-2 text-sm text-muted">
						{m.settings_import_preview_summary({
							date: new Date(importPreview.exportedAt).toLocaleString(localeTag),
							lessons: importPreview.lessonCount,
							cards: importPreview.cardCount
						})}
					</p>
					<p class="mt-1 text-sm text-muted">
						{m.settings_import_preview_warning()}
					</p>
					<p class="mt-1 text-sm text-muted">
						{m.settings_import_preview_safety_copy()}
					</p>
					{#if safetyCopyFailed}
						<p class="mt-2 text-sm text-foreground" role="alert" data-testid="safety-copy-failed">
							{m.settings_safety_copy_failed()}
						</p>
					{/if}
					<div class="mt-4 flex flex-wrap gap-2">
						<button
							type="button"
							class="btn-primary text-sm"
							onclick={() => confirmImport()}
							disabled={importing}
							data-testid="import-confirm"
						>
							{importing
								? m.settings_importing()
								: safetyCopyFailed
									? m.common_retry()
									: m.settings_import_confirm()}
						</button>
						{#if safetyCopyFailed}
							<button
								type="button"
								class="btn-secondary text-sm"
								onclick={() => confirmImport(true)}
								disabled={importing}
								data-testid="import-confirm-anyway"
							>
								{m.settings_import_restore_anyway()}
							</button>
						{/if}
						<button
							type="button"
							class="btn-secondary text-sm"
							onclick={clearImport}
							disabled={importing}
							data-testid="import-cancel"
						>
							{m.common_cancel()}
						</button>
					</div>
				{/if}
			</Modal>

			<Modal
				open={!!syncPreview}
				labelledby="sync-preview-title"
				testid="sync-preview"
				onClose={() => {
					if (!syncImporting) cancelSyncImport();
				}}
			>
				{#if syncPreview}
					<h2 id="sync-preview-title" class="font-semibold text-balance text-foreground">
						{m.sync_preview_title()}
					</h2>
					<p class="mt-2 text-sm text-muted">
						{m.sync_preview_body({
							reviews: syncPreview.newReviews,
							lessons: syncPreview.newProgress,
							cards: syncPreview.newCards,
							assessments: syncPreview.newAssessments
						})}
					</p>
					{#if syncPreview.replaced > 0}
						<p class="mt-1 text-sm text-muted" data-testid="sync-preview-replaced">
							{syncPreview.replaced === 1
								? m.sync_preview_replaced_one()
								: m.sync_preview_replaced_other({ count: syncPreview.replaced })}
						</p>
					{/if}
					<p class="mt-1 text-sm text-muted" data-testid="sync-preview-safety-copy">
						{m.settings_import_preview_safety_copy()}
					</p>
					{#if syncSafetyCopyFailed}
						<p
							class="mt-2 text-sm text-foreground"
							role="alert"
							data-testid="sync-safety-copy-failed"
						>
							{m.sync_safety_copy_failed()}
						</p>
					{/if}
					<div class="mt-4 flex flex-wrap gap-2">
						<button
							type="button"
							class="btn-primary text-sm"
							onclick={() => confirmSyncImport()}
							disabled={syncImporting}
							data-testid="sync-confirm"
						>
							{syncImporting
								? m.settings_importing()
								: syncSafetyCopyFailed
									? m.common_retry()
									: m.sync_confirm()}
						</button>
						{#if syncSafetyCopyFailed}
							<button
								type="button"
								class="btn-secondary text-sm"
								onclick={() => confirmSyncImport(true)}
								disabled={syncImporting}
								data-testid="sync-confirm-anyway"
							>
								{m.sync_merge_anyway()}
							</button>
						{/if}
						<button
							type="button"
							class="btn-secondary text-sm"
							onclick={cancelSyncImport}
							disabled={syncImporting}
							data-testid="sync-cancel"
						>
							{m.common_cancel()}
						</button>
					</div>
				{/if}
			</Modal>

			{#if message}
				<!-- Sticky so feedback is visible next to whatever control triggered it, not at the page foot. -->
				<div class="fp-settings-feedback">
					<p class="text-sm text-foreground" role="alert" data-testid="settings-message">
						{message}
					</p>
				</div>
			{/if}
		</div>
	{:else if loadError}
		<InfoBanner variant="error" role="alert" class="mt-5">
			<p>{m.home_load_error()}</p>
			<button
				type="button"
				class="btn-secondary mt-3 text-sm"
				onclick={() => void loadSettingsPage()}
			>
				{m.common_retry()}
			</button>
		</InfoBanner>
	{:else}
		<div class="mt-5 space-y-6" aria-busy="true">
			<p class="sr-only" role="status">{m.common_loading()}</p>
			<div class="fp-skeleton h-40 w-full"></div>
			<div class="fp-skeleton h-28 w-full"></div>
			<div class="fp-skeleton h-28 w-full"></div>
		</div>
	{/if}
</main>

<style>
	.fp-settings-feedback {
		position: sticky;
		bottom: calc(var(--fp-bottom-nav-h) + 0.75rem);
		z-index: 5;
		padding: 10px 14px;
		background: var(--fp-paper);
		border: 1px solid var(--fp-border);
		border-radius: var(--fp-r-md);
		box-shadow: var(--fp-elevation-2);
	}
	@media (min-width: 768px) and (min-height: 501px) {
		.fp-settings-feedback {
			bottom: max(1rem, var(--fp-safe-bottom));
		}
	}
	@media (orientation: landscape) and (max-height: 500px) {
		.fp-settings-feedback {
			bottom: max(0.5rem, var(--fp-safe-bottom));
		}
	}
	/* Danger zone — error token instead of raw red scale, themed both ways. */
	.fp-danger-zone {
		border: 1px solid color-mix(in srgb, var(--fp-error) 40%, transparent);
		background: color-mix(in srgb, var(--fp-error) 8%, var(--fp-paper));
		border-radius: var(--fp-r-xl);
		padding: 1rem;
	}
	.fp-danger-title {
		color: color-mix(in srgb, var(--fp-error) 75%, var(--fp-ink));
	}
	.fp-danger-text {
		color: color-mix(in srgb, var(--fp-error) 65%, var(--fp-ink));
	}
	.fp-danger-btn {
		background: var(--fp-error);
		color: var(--fp-on-error);
		outline-color: var(--fp-ink);
		touch-action: manipulation;
	}
	.fp-danger-btn-outline {
		border: 1px solid color-mix(in srgb, var(--fp-error) 45%, transparent);
		color: color-mix(in srgb, var(--fp-error) 80%, var(--fp-ink));
		outline-color: var(--fp-ink);
		touch-action: manipulation;
	}
	@media (hover: hover) and (pointer: fine) {
		.fp-danger-btn:hover {
			background: color-mix(in srgb, var(--fp-error) 85%, #000);
		}
		.fp-danger-btn-outline:hover {
			border-color: var(--fp-error);
		}
	}
</style>
