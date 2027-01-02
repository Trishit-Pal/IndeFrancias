<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import CharacterMira from './CharacterMira.svelte';
	import { NATIVE_LANGUAGES, uiLanguageLabel, type NativeLanguage } from '$lib/profile/types';
	import * as m from '$lib/paraglide/messages';

	let {
		nativeLanguage = $bindable(),
		reduceMotion = false,
		finishing = false,
		headingEl = $bindable(null),
		onLanguageSelect,
		onNext,
		onStartA1,
		onStartPlacement
	}: {
		nativeLanguage: NativeLanguage;
		reduceMotion?: boolean;
		finishing?: boolean;
		headingEl?: HTMLElement | null;
		onLanguageSelect: () => void;
		onNext: () => void;
		onStartA1: () => void;
		onStartPlacement: () => void;
	} = $props();

	const highlights = [
		{ icon: 'bridge', text: m.onb_p1 },
		{ icon: 'offline', text: m.onb_p2 },
		{ icon: 'cards', text: m.onb_p3 }
	] as const;
</script>

<div class="text-center">
	<div class="flex justify-center">
		<CharacterMira size="lg" animate={!reduceMotion} />
	</div>
	<h1
		bind:this={headingEl}
		tabindex="-1"
		data-testid="onboarding-heading"
		class="fp-display-lg mt-3 text-balance text-foreground outline-none focus:outline focus:outline-2 focus:outline-offset-4 focus:outline-[var(--fp-ink)]"
	>
		{m.onb_title()}
	</h1>
	<p class="mx-auto mt-1.5 max-w-md text-sm text-muted md:text-base">{m.onb_subtitle()}</p>

	<ul class="surface-card mt-5 divide-y divide-border text-left">
		{#each highlights as point, i (point.icon)}
			<li class="fp-stagger-item flex items-center gap-3 px-4 py-2.5" style="--fp-stagger: {i}">
				<span class="shrink-0 text-primary"><Icon name={point.icon} size={20} /></span>
				<span class="text-sm text-foreground">{point.text()}</span>
			</li>
		{/each}
	</ul>

	<section class="mt-5 text-left" aria-labelledby="onb-lang-heading">
		<h2 id="onb-lang-heading" class="text-sm font-semibold text-foreground">
			{m.onb_native_title()}
		</h2>
		<p class="mt-0.5 text-xs text-muted">{m.onb_native_desc()}</p>
		<div
			class="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3"
			role="radiogroup"
			aria-labelledby="onb-lang-heading"
		>
			{#each NATIVE_LANGUAGES as lang (lang)}
				<label
					data-testid="native-lang-{lang}"
					class="surface-card fp-pressable fp-focus-within flex min-h-11 min-w-0 cursor-pointer items-center px-3 py-2 text-left text-sm {nativeLanguage ===
					lang
						? 'option-selected'
						: 'hover:border-primary/50'}"
				>
					<input
						type="radio"
						name="native-language"
						value={lang}
						bind:group={nativeLanguage}
						onchange={onLanguageSelect}
						class="sr-only"
					/>
					<span class="min-w-0 font-semibold break-words text-foreground">
						{uiLanguageLabel(lang)}
					</span>
				</label>
			{/each}
		</div>
	</section>

	<div class="mt-6 space-y-2">
		<button
			type="button"
			class="btn-primary w-full text-base"
			data-testid="onboarding-next"
			onclick={onNext}
		>
			{m.onb_next()}
		</button>
		<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
			<button
				type="button"
				class="btn-secondary w-full text-sm"
				data-testid="onboarding-skip"
				disabled={finishing}
				onclick={onStartA1}
			>
				{m.onb_quick_start_a1()}
			</button>
			<button
				type="button"
				class="btn-secondary w-full text-sm"
				data-testid="onboarding-welcome-placement"
				disabled={finishing}
				onclick={onStartPlacement}
			>
				{m.settings_placement_take()}
			</button>
		</div>
	</div>
</div>
