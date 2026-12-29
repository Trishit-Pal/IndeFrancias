<script lang="ts">
	import { resolve } from '$app/paths';
	import { settingsRepo, type Settings } from '$lib/db';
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
	import { MIN_SYNC_PASSPHRASE_LENGTH } from '$lib/sync/crypto';
	import { dataFileMessage } from '$lib/pwa/dataFileMessage';
	import type { MergeSummary } from '$lib/pwa/merge';
	import { ensurePersistence } from '$lib/pwa/persist';
	import { isNativePlatform } from '$lib/platform';
	import { exportBackupNative } from '$lib/platform/backup';
	import { todayKey } from '$lib/utils/date';
	import Modal from '$lib/components/Modal.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import * as m from '$lib/paraglide/messages';

	const REVOKE_URL_DELAY_MS = 10_000;

	let {
		settings,
		persisted,
		localeTag,
		onSettingsChanged,
		onPersistedChanged,
		onMessage
	}: {
		settings: Settings;
		persisted: boolean;
		localeTag: string;
		onSettingsChanged: (next: Settings) => void;
		onPersistedChanged: (next: boolean) => void;
		onMessage: (text: string) => void;
	} = $props();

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

	async function requestPersist() {
		const granted = await ensurePersistence();
		onPersistedChanged(granted);
		onMessage(granted ? m.settings_persist_granted() : m.settings_persist_denied());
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

	async function download(isSafetyCopy = false): Promise<boolean> {
		try {
			const json = await exportBackup();
			const filename = `frenchpath-backup-${todayKey()}.json`;
			if (isNativePlatform()) {
				await exportBackupNative(json, filename);
			} else {
				saveViaBrowser(json, filename);
			}
			if (!isSafetyCopy) {
				const saved = await settingsRepo.saveSettings({ lastExportAt: new Date().toISOString() });
				onSettingsChanged(saved);
				onMessage(m.settings_backup_downloaded());
			}
			return true;
		} catch (error) {
			if (!isSafetyCopy) {
				onMessage(dataFileMessage(error, m.settings_backup_export_failed()));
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
			onMessage(m.settings_file_too_large({ mb: Math.round(MAX_BACKUP_BYTES / 1024 / 1024) }));
			return;
		}
		try {
			const json = await file.text();
			importPreview = await previewBackup(json);
			pendingImportJson = json;
		} catch (error) {
			onMessage(dataFileMessage(error, m.settings_import_failed()));
		}
	}

	async function confirmImport(skipSafetyCopy = false) {
		if (!pendingImportJson || importing) return;
		const json = pendingImportJson;
		importing = true;
		safetyCopyFailed = false;
		try {
			if (!skipSafetyCopy && (await hasDataToLose()) && !(await download(true))) {
				safetyCopyFailed = true;
				return;
			}
			await importBackup(json);
			restoreDone = true;
		} catch (error) {
			onMessage(dataFileMessage(error, m.settings_import_failed()));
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
			onMessage(m.sync_passphrase_hint({ min: MIN_SYNC_PASSPHRASE_LENGTH }));
			return;
		}
		try {
			const json = await exportSyncFile(syncPassphrase);
			const filename = `frenchpath-sync-${todayKey()}.fpsync`;
			if (isNativePlatform()) {
				await exportBackupNative(json, filename);
			} else {
				saveViaBrowser(json, filename);
			}
			onMessage(m.sync_success());
		} catch (error) {
			onMessage(dataFileMessage(error, m.settings_backup_export_failed()));
		}
	}

	async function onSyncFile(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		syncDone = false;
		if (file.size > MAX_SYNC_BYTES) {
			onMessage(m.settings_file_too_large({ mb: Math.round(MAX_SYNC_BYTES / 1024 / 1024) }));
			return;
		}
		if (syncPassphrase.length < MIN_SYNC_PASSPHRASE_LENGTH) {
			onMessage(m.sync_passphrase_hint({ min: MIN_SYNC_PASSPHRASE_LENGTH }));
			return;
		}
		try {
			const json = await file.text();
			syncPreview = await previewSyncMerge(json, syncPassphrase);
			pendingSyncJson = json;
		} catch (error) {
			onMessage(dataFileMessage(error, m.settings_import_failed()));
		}
	}

	async function confirmSyncImport(skipSafetyCopy = false) {
		if (!pendingSyncJson || syncImporting) return;
		const json = pendingSyncJson;
		const passphrase = syncPassphrase;
		syncImporting = true;
		syncSafetyCopyFailed = false;
		try {
			if (!skipSafetyCopy && (await hasDataToLose()) && !(await download(true))) {
				syncSafetyCopyFailed = true;
				return;
			}
			await importSyncMerge(json, passphrase);
			syncDone = true;
		} catch (error) {
			onMessage(dataFileMessage(error, m.settings_import_failed()));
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
</script>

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
				name="sync-passphrase"
				type={showPassphrase ? 'text' : 'password'}
				autocomplete="off"
				spellcheck={false}
				aria-describedby="sync-passphrase-hint"
				class="field-input min-w-0 flex-1"
				bind:value={syncPassphrase}
				data-testid="sync-passphrase"
			/>
			<button
				type="button"
				class="btn-secondary shrink-0 px-3"
				data-testid="sync-passphrase-toggle"
				aria-pressed={showPassphrase}
				aria-label={showPassphrase ? m.settings_passphrase_hide() : m.settings_passphrase_show()}
				onclick={() => (showPassphrase = !showPassphrase)}
			>
				<Icon name={showPassphrase ? 'eye-off' : 'eye'} size={18} />
			</button>
		</div>
		<p id="sync-passphrase-hint" class="mt-1 text-xs text-muted">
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
				aria-busy={importing}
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
		{#if syncPreview.newPractice > 0 || syncPreview.newMistakes > 0}
			<p class="mt-1 text-sm text-muted" data-testid="sync-preview-practice">
				{m.sync_preview_practice({
					practice: syncPreview.newPractice,
					mistakes: syncPreview.newMistakes
				})}
			</p>
		{/if}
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
			<p class="mt-2 text-sm text-foreground" role="alert" data-testid="sync-safety-copy-failed">
				{m.sync_safety_copy_failed()}
			</p>
		{/if}
		<div class="mt-4 flex flex-wrap gap-2">
			<button
				type="button"
				class="btn-primary text-sm"
				onclick={() => confirmSyncImport()}
				disabled={syncImporting}
				aria-busy={syncImporting}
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
