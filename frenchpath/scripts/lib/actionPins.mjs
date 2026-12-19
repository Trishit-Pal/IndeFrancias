// Finds GitHub Actions `uses:` references that are not pinned to a full commit SHA.
// A tag like @v4 can be moved by whoever controls the action's repo; a 40-hex SHA cannot.
// Pure so src/lib/security/actionPins.spec.ts can test it; verify-action-pins.mjs is the CLI.

const USES = /^\s*(?:-\s+)?uses:\s*['"]?([^\s'"#]+)['"]?/;
const FULL_SHA = /^[0-9a-f]{40}$/;

/**
 * @param {string} yaml workflow file contents
 * @returns {{ line: number, ref: string }[]} every unpinned remote action reference
 */
export function findUnpinnedActions(yaml) {
	/** @type {{ line: number, ref: string }[]} */
	const found = [];
	yaml.split(/\r?\n/).forEach((text, i) => {
		const ref = USES.exec(text)?.[1];
		if (!ref) return;
		// Same-repo composite actions and container images are not fetched by tag from a third party here.
		if (ref.startsWith('./') || ref.startsWith('docker://')) return;
		const at = ref.lastIndexOf('@');
		const pin = at === -1 ? '' : ref.slice(at + 1);
		if (!FULL_SHA.test(pin)) found.push({ line: i + 1, ref });
	});
	return found;
}
