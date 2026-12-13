/** Characters offered by the accent bar, in the order French learners reach for them. */
export const ACCENT_CHARS = ['é', 'è', 'ê', 'à', 'ù', 'ç', 'œ', 'î', 'ô', 'â', '’'] as const;

/** Upper-case form of a key; the apostrophe has none and stays as it is. */
export function accentCase(char: string, upper: boolean): string {
	return upper ? char.toLocaleUpperCase('fr') : char;
}

/**
 * Puts `char` where the caret is, replacing any selected text, and reports where the
 * caret belongs afterwards. A null selection (some mobile inputs) appends.
 */
export function insertAtSelection(
	value: string,
	selectionStart: number | null,
	selectionEnd: number | null,
	char: string
): { text: string; caret: number } {
	const start = Math.min(selectionStart ?? value.length, value.length);
	const end = Math.min(Math.max(selectionEnd ?? start, start), value.length);
	return {
		text: value.slice(0, start) + char + value.slice(end),
		caret: start + char.length
	};
}
