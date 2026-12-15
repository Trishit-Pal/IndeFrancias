import type { CapacitorConfig } from '@capacitor/cli';

// Capacitor wraps the built SvelteKit PWA (build/) into the Android/iOS shell.
// Run `npm run build:cap` (build + copy 200.html→index.html) before `npx cap sync`.
// See docs/product/mobile-architecture.md.
const config: CapacitorConfig = {
	appId: 'app.frenchpath',
	appName: 'FrenchPath',
	webDir: 'build',
	backgroundColor: '#f7f3ec', // --fp-canvas (light); the WebView repaints for dark once the app boots
	android: {
		backgroundColor: '#f7f3ec'
	},
	ios: {
		backgroundColor: '#f7f3ec',
		// CSS env(safe-area-inset-*) owns safe-area clearance across all 4 edges.
		contentInset: 'never'
	},
	plugins: {
		SplashScreen: {
			launchShowDuration: 800,
			backgroundColor: '#f7f3ec',
			showSpinner: false
		}
	}
};

export default config;
