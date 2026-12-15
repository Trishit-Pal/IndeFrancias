<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { installState } from '$lib/pwa/installState.svelte';
	import * as m from '$lib/paraglide/messages';

	let {
		compact = false
	}: {
		/** Settings view ignores home dismissal and shows only when installable. */
		compact?: boolean;
	} = $props();

	const activeMode = $derived(compact ? installState.canPromptInSettings : installState.mode);
</script>

{#if activeMode !== 'none'}
	<section
		class="surface-card p-4"
		aria-label={m.install_banner_title()}
		data-testid={compact ? 'settings-install-card' : 'install-app-banner'}
	>
		<div class="flex items-start gap-3">
			<span
				class="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary/10 text-primary"
				aria-hidden="true"
			>
				<Icon name="offline" size={18} />
			</span>
			<div class="min-w-0 flex-1">
				<h2 class="fp-serif text-sm font-semibold text-foreground">
					{m.install_banner_title()}
				</h2>
				<p class="mt-1 text-xs text-muted">
					{activeMode === 'ios-manual' ? m.install_ios_guide() : m.install_banner_desc()}
				</p>
				<div class="mt-3 flex flex-wrap gap-2">
					{#if activeMode === 'prompt'}
						<button
							type="button"
							class="btn-primary text-xs"
							disabled={installState.installing}
							onclick={() => void installState.promptInstall()}
							data-testid="install-app-cta"
						>
							{m.install_banner_cta()}
						</button>
					{/if}
					{#if !compact}
						<button
							type="button"
							class="btn-secondary text-xs"
							onclick={() => installState.dismiss()}
							data-testid="install-app-dismiss"
						>
							{m.install_banner_dismiss()}
						</button>
					{/if}
				</div>
			</div>
		</div>
	</section>
{/if}
