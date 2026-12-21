// Fails (exit 1) when any workflow under .github/workflows uses an action that is not pinned
// to a full commit SHA. Run from frenchpath/: `npm run security:pins`.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { findUnpinnedActions } from './lib/actionPins.mjs';

const WORKFLOWS = path.resolve('..', '.github', 'workflows');

const files = (await readdir(WORKFLOWS)).filter((f) => /\.ya?ml$/.test(f));
let bad = 0;
for (const file of files) {
	const unpinned = findUnpinnedActions(await readFile(path.join(WORKFLOWS, file), 'utf8'));
	for (const { line, ref } of unpinned) {
		bad += 1;
		console.error(`${file}:${line}  ${ref}  (pin to a full commit SHA)`);
	}
}

if (bad > 0) {
	console.error(`\n${bad} unpinned action reference(s).`);
	process.exit(1);
}
console.log(`All action references in ${files.length} workflow file(s) are SHA-pinned.`);
