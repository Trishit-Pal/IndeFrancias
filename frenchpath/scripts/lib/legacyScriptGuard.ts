// Safety latch for retired pre-curation seeding & mechanical gloss scripts.
// All 58 lesson packs now carry hand-curated 12-language native-script glosses;
// running legacy seeders without an explicit override flag would overwrite them.
export const LEGACY_OVERWRITE_FLAG = '--force-legacy-overwrite';

export function hasLegacyOverwriteFlag(argv: readonly string[] = process.argv): boolean {
	return argv.includes(LEGACY_OVERWRITE_FLAG);
}

export function assertLegacyOverwriteAllowed(
	scriptName: string,
	argv: readonly string[] = process.argv
): void {
	if (hasLegacyOverwriteFlag(argv)) return;
	console.error(
		`[DEPRECATED] ${scriptName} is retired because all 58 packs now carry curated 12-language glosses.\n` +
			`Running it would overwrite curated content. Use \`npm run content:validate\`, \`npm run content:proofread\`,\n` +
			`or \`npm run content:export-review\` instead (see docs/content-curation.md).\n` +
			`Pass ${LEGACY_OVERWRITE_FLAG} only if you intentionally want to run this legacy script.`
	);
	process.exit(1);
}
