function isEditableTarget(event: KeyboardEvent): boolean {
	const target = event.target as { tagName?: string; isContentEditable?: boolean } | null;
	return Boolean(
		target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? '')
	);
}

/**
 * The digit (1–9) of a plain key press used as a shortcut, else null.
 * A held key, a modifier chord and anything typed into a field are not shortcuts.
 */
export function digitKey(event: KeyboardEvent): number | null {
	if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return null;
	if (isEditableTarget(event)) return null;
	return /^[1-9]$/.test(event.key) ? Number(event.key) : null;
}

/**
 * True for a single-key non-modifier shortcut (e.g. `'r'` or `'?'`) pressed outside editable fields.
 */
export function isShortcutKey(event: KeyboardEvent, key: string): boolean {
	if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return false;
	if (isEditableTarget(event)) return false;
	return event.key.toLowerCase() === key.toLowerCase();
}
