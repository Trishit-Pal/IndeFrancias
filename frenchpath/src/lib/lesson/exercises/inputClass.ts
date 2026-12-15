const DEFAULT_BASE =
	'min-h-11 w-full rounded-[12px] border-2 bg-input px-3 py-2 text-base text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]';

export const INLINE_ANSWER_BASE =
	'min-h-11 rounded-[12px] border-2 bg-input px-3 py-2 text-base text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fp-ink)]';

/** Shared styling for free-text answer inputs (sage/error border after submit).
 *  Reuses .option-correct/.option-incorrect (layout.css) so text inputs and
 *  MCQ-style choices read as one system — bg-input/text-foreground already in
 *  `base` sit in Tailwind's utilities layer, which outranks those classes'
 *  components-layer background/color, so only the border color shows through.
 *  `base` overrides the layout classes for inline inputs (e.g. cloze blanks). */
export function answerInputClass(
	submitted: boolean,
	correct: boolean,
	base = DEFAULT_BASE
): string {
	if (submitted && correct) return `${base} option-correct`;
	if (submitted) return `${base} option-incorrect`;
	return `${base} border-primary`;
}
