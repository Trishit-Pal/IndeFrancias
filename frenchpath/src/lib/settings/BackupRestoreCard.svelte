<script lang="ts">
	import { settingsRepo, type Settings } from '$lib/db';
	import {
		exportBackup,
		importBackup,
		previewBackup,
		hasDataToLose,
		MAX_BACKUP_BYTES,
		type BackupPreview
	} from '$lib/pwa/backup';
	import { dataFileMessage } from '$lib/pwa/dataFileMessage';
	import { ensurePersistence } from '$lib/pwa/persist';
	import { isNativePlatform } from '$lib/platform';
	import {
		downloadWebFile,
		exportBackupNative,
		shareOrDownloadWebFile
	} from '$lib/platform/backup';
	import { todayKey } from '$lib/utils/date';
	import Modal from '$lib/components/Modal.svelte';
	import * as m from '$lib/paraglide/messages';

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
	let exporting = $state(false);
	let safetyCopyFailed = $state(false);
	let restoreDone = $state(false);

	async function requestPersist() {
		const granted = await ensurePersistence();
		onPersistedChanged(granted);
		onMessage(granted ? m.settings_persist_granted() : m.settings_persist_denied());
	}

	export async function exportSafetyCopy(): Promise<boolean> {
		try {
			const json = await exportBackup();
			const filename = `frenchpath-backup-${todayKey()}.json`;
			if (isNativePlatform()) {
				await exportBackupNative(json, filename);
			} else {
				downloadWebFile(json, filename);
			}
			return true;
		} catch {
			return false;
		}
	}

	async function exportUserBackup(): Promise<void> {
		if (exporting) return;
		exporting = true;
		try {
			const json = await exportBackup();
			const filename = `frenchpath-backup-${todayKey()}.json`;
			if (isNativePlatform()) {
				await exportBackupNative(json, filename);
			} else {
				const outcome = await shareOrDownloadWebFile(json, filename);
				if (outcome === 'cancelled') return;
			}
			const saved = await settingsRepo.saveSettings({ lastExportAt: new Date().toISOString() });
			onSettingsChanged(saved);
			onMessage(m.settings_backup_downloaded());
		} catch (error) {
			onMessage(dataFileMessage(error, m.settings_backup_export_failed()));
		} finally {
			exporting = false;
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
			if (!skipSafetyCopy && (await hasDataToLose()) && !(await exportSafetyCopy())) {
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
</script>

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
			disabled={exporting}
			aria-busy={exporting}
			onclick={() => void exportUserBackup()}
			data-testid="backup-export"
		>
			{m.settings_backup_export()}
		</button>
		<label class="btn-secondary fp-focus-within cursor-pointer text-sm" data-testid="backup-import">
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
