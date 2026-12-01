// Revoking synchronously after click() cancels the download on Safari.
// A safety copy stays alive until pagehide so a slow download sheet is not cancelled.

export const BLOB_URL_REVOKE_DELAY_MS = 10_000;

export function saveJsonDownload(json: string, filename: string, holdUntilPageHide: boolean): void {
	const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	link.click();
	if (holdUntilPageHide) {
		const onPageHide = () => {
			URL.revokeObjectURL(url);
			window.removeEventListener('pagehide', onPageHide);
		};
		window.addEventListener('pagehide', onPageHide);
		return;
	}
	setTimeout(() => URL.revokeObjectURL(url), BLOB_URL_REVOKE_DELAY_MS);
}
