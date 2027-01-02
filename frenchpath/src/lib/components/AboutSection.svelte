<script lang="ts">
	import * as m from '$lib/paraglide/messages';
	import { getLocale } from '$lib/paraglide/runtime';
	import {
		GITHUB_ISSUES_URL,
		PUBLIC_FEEDBACK_FORM_URL,
		collectBrowserDiagnostics,
		formatDiagnosticReport
	} from '$lib/platform/diagnostics';

	let { version }: { version: string } = $props();

	let diagStatus = $state('');
	let copyingDiag = $state(false);

	// Licences read from each package's LICENSE / package.json. Proper names, not translated.
	const credits: { name: string; licence: string; notice?: string }[] = [
		{
			name: 'Newsreader (font)',
			licence: 'SIL OFL 1.1',
			notice: 'Copyright 2020 The Newsreader Project Authors'
		},
		{
			name: 'Plus Jakarta Sans (font)',
			licence: 'SIL OFL 1.1',
			notice: 'Copyright 2020 The Plus Jakarta Project Authors'
		},
		{
			name: 'DM Mono (font)',
			licence: 'SIL OFL 1.1',
			notice: 'Copyright 2020 The DM Mono Project Authors'
		},
		{
			name: 'Tiro Devanagari Hindi (font)',
			licence: 'SIL OFL 1.1',
			notice: 'Copyright 2020 The Tiro Devanagari Hindi Project Authors'
		},
		{ name: 'Vosk French small model 0.22 (vosk-model-small-fr-0.22)', licence: 'Apache 2.0' },
		{ name: 'vosk-browser', licence: 'Apache 2.0' },
		{
			name: 'Kokoro-82M (ff_siwis / SIWIS French Speech Synthesis Database)',
			licence: 'Apache 2.0 / CC-BY 4.0',
			notice: 'University of Edinburgh SIWIS French Speech Synthesis Database'
		},
		{
			name: 'Piper French MLS (fr_FR-mls-medium / OpenSLR 94)',
			licence: 'MIT / CC-BY 4.0',
			notice: 'Multilingual LibriSpeech French corpus (OpenSLR 94)'
		},
		{ name: 'fsrs-browser', licence: 'BSD 3-Clause', notice: 'Copyright 2023 Alex Nguyen' },
		{ name: 'ts-fsrs', licence: 'MIT', notice: 'Copyright (c) 2026 Open Spaced Repetition' },
		{ name: 'Svelte and SvelteKit', licence: 'MIT' },
		{ name: 'zod, Capacitor', licence: 'MIT' },
		{ name: 'idb', licence: 'ISC' }
	];

	async function copyDiagnostics() {
		if (copyingDiag) return;
		copyingDiag = true;
		diagStatus = '';
		try {
			const summary = await collectBrowserDiagnostics(version, getLocale());
			const report = formatDiagnosticReport(summary);
			if (!navigator.clipboard?.writeText) {
				throw new Error('Clipboard API unavailable');
			}
			await navigator.clipboard.writeText(report);
			diagStatus = m.about_diagnostics_copied();
		} catch {
			diagStatus = m.about_diagnostics_copy_failed();
		} finally {
			copyingDiag = false;
		}
	}
</script>

<section class="surface-card p-4" data-testid="about-section">
	<h2 class="font-semibold text-balance text-foreground">{m.about_title()}</h2>
	<p class="mt-2 text-sm text-muted" data-testid="app-version">{m.about_version({ version })}</p>
	<ul class="mt-2 text-sm text-foreground">
		{#if PUBLIC_FEEDBACK_FORM_URL}
			<li>
				<!-- eslint-disable svelte/no-navigation-without-resolve -- external link; a navigation is not governed by connect-src -->
				<a
					href={PUBLIC_FEEDBACK_FORM_URL}
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex min-h-11 items-center font-medium text-primary underline"
					data-testid="public-feedback-link"
				>
					{m.about_public_feedback()}
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</li>
		{/if}
		<li>
			<!-- eslint-disable svelte/no-navigation-without-resolve -- external link; a navigation is not governed by connect-src -->
			<a
				href={GITHUB_ISSUES_URL}
				target="_blank"
				rel="noopener noreferrer"
				class="inline-flex min-h-11 items-center underline"
				data-testid="feedback-link"
			>
				{m.about_feedback()}
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</li>
		<li>
			<!-- eslint-disable svelte/no-navigation-without-resolve -- static prerendered page -->
			<a
				href="/privacy"
				class="inline-flex min-h-11 items-center underline"
				data-testid="privacy-link"
			>
				{m.about_privacy()}
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</li>
	</ul>

	<div class="mt-2">
		<button
			type="button"
			class="btn-secondary text-sm"
			disabled={copyingDiag}
			onclick={() => void copyDiagnostics()}
			data-testid="copy-diagnostics"
		>
			{m.about_copy_diagnostics()}
		</button>
		{#if diagStatus}
			<p
				class="mt-2 text-xs text-muted"
				role="status"
				aria-live="polite"
				data-testid="diagnostics-status"
			>
				{diagStatus}
			</p>
		{/if}
	</div>

	<details class="mt-3" data-testid="licenses">
		<summary class="flex min-h-11 cursor-pointer items-center text-sm text-foreground underline">
			{m.about_licenses()}
		</summary>
		<p class="mt-1 text-xs text-muted">{m.about_licenses_intro()}</p>
		<ul class="mt-2 space-y-2 text-sm text-foreground">
			{#each credits as credit (credit.name)}
				<li>
					{credit.name} — {credit.licence}
					{#if credit.notice}<span class="block text-xs text-muted">{credit.notice}</span>{/if}
				</li>
			{/each}
		</ul>
	</details>
</section>
