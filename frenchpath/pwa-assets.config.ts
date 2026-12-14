import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Rasterises static/icon.svg into the PWA icon set (any + full-bleed espresso maskable + apple-touch).
export default defineConfig({
	preset: {
		...minimal2023Preset,
		maskable: {
			...minimal2023Preset.maskable,
			padding: 0.12,
			resizeOptions: { background: '#1f1916' }
		},
		apple: {
			...minimal2023Preset.apple,
			padding: 0,
			resizeOptions: { background: '#1f1916' }
		}
	},
	images: ['static/icon.svg']
});
