// Backup and sync file export helpers across native (Capacitor) and web (PWA).
// Mobile browsers supporting Web Share Level 2 files get a 1-tap OS share sheet
// (Files, Google Drive, WhatsApp); desktop browsers and safety-copy downloads
// fall through cleanly to a standard Blob download.

const REVOKE_URL_DELAY_MS = 10_000;

export type WebExportOutcome = 'shared' | 'downloaded' | 'cancelled';

/** Direct browser download; revokes asynchronously so Safari finishes saving. */
export function downloadWebFile(
	content: string,
	filename: string,
	mimeType = 'application/json'
): void {
	const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), REVOKE_URL_DELAY_MS);
}

/**
 * Shares a backup or sync file via the OS Share Sheet when supported on mobile web,
 * falling back to a direct browser download otherwise.
 */
export async function shareOrDownloadWebFile(
	content: string,
	filename: string,
	mimeType = 'application/json'
): Promise<WebExportOutcome> {
	if (
		typeof navigator !== 'undefined' &&
		typeof File !== 'undefined' &&
		typeof navigator.share === 'function'
	) {
		const file = new File([content], filename, { type: mimeType });
		if (navigator.canShare?.({ files: [file] })) {
			try {
				await navigator.share({ files: [file], title: filename });
				return 'shared';
			} catch (error) {
				if (error instanceof Error && error.name === 'AbortError') {
					return 'cancelled';
				}
				// Fall back to direct download if OS share fails (e.g. expired user activation).
			}
		}
	}
	downloadWebFile(content, filename, mimeType);
	return 'downloaded';
}

export async function exportBackupNative(json: string, filename: string): Promise<void> {
	const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
	const { Share } = await import('@capacitor/share');
	await Filesystem.writeFile({
		path: filename,
		data: json,
		directory: Directory.Cache,
		encoding: Encoding.UTF8
	});
	const { uri } = await Filesystem.getUri({ path: filename, directory: Directory.Cache });
	await Share.share({ title: 'FrenchPath backup', url: uri });
}
