// Idempotent post-`cap add android` setup:
// 1. Adds RECORD_AUDIO + MODIFY_AUDIO_SETTINGS permissions to AndroidManifest.xml.
// 2. Injects env-var-driven release signing and package.json versionName/versionCode into build.gradle.
// 3. Generates Riviera #f7f3ec launcher icons and splash screens when assets exist.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ANDROID_DIR = path.resolve('android');
if (!existsSync(ANDROID_DIR)) {
	console.error(
		'configure-android: android/ directory not found; run `npx cap add android` first.'
	);
	process.exit(1);
}

const pkg = JSON.parse(readFileSync(path.resolve('package.json'), 'utf8'));
const rawVersion = String(pkg.version ?? '1.0.0');
const [core = '1.0.0'] = rawVersion.split('-');
const [maj = 1, min = 0, pat = 0] = core.split('.').map(Number);
const versionCode = Math.max(1, maj * 10000 + min * 100 + pat);

// 1. AndroidManifest.xml permissions
const manifestPath = path.join(ANDROID_DIR, 'app/src/main/AndroidManifest.xml');
let manifest = readFileSync(manifestPath, 'utf8');
for (const perm of [
	'android.permission.RECORD_AUDIO',
	'android.permission.MODIFY_AUDIO_SETTINGS'
]) {
	if (!manifest.includes(perm)) {
		manifest = manifest.replace(
			'</manifest>',
			`    <uses-permission android:name="${perm}" />\n</manifest>`
		);
	}
}
writeFileSync(manifestPath, manifest, 'utf8');

// 2. app/build.gradle version + env-driven signing
const gradlePath = path.join(ANDROID_DIR, 'app/build.gradle');
let gradle = readFileSync(gradlePath, 'utf8');
gradle = gradle
	.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
	.replace(/versionName\s+"[^"]+"/, `versionName "${rawVersion}"`);

if (!gradle.includes('frenchpathKeystorePath')) {
	const headerVars = [
		'def frenchpathKeystorePath = System.getenv("FRENCHPATH_KEYSTORE_PATH")',
		'def frenchpathKeystorePassword = System.getenv("FRENCHPATH_KEYSTORE_PASSWORD")',
		'def frenchpathKeyAlias = System.getenv("FRENCHPATH_KEY_ALIAS")',
		'def frenchpathKeyPassword = System.getenv("FRENCHPATH_KEY_PASSWORD")',
		''
	].join('\n');
	gradle = headerVars + gradle;

	const signingBlock = [
		'    signingConfigs {',
		'        release {',
		'            if (frenchpathKeystorePath) {',
		'                storeFile file(frenchpathKeystorePath)',
		'                storePassword frenchpathKeystorePassword',
		'                keyAlias frenchpathKeyAlias',
		'                keyPassword frenchpathKeyPassword',
		'            }',
		'        }',
		'    }',
		'    buildTypes {'
	].join('\n');
	gradle = gradle.replace(/\s*buildTypes\s*\{/, `\n${signingBlock}`);
	gradle = gradle.replace(
		/(buildTypes\s*\{[\s\S]*?release\s*\{)/,
		'$1\n            if (frenchpathKeystorePath) { signingConfig signingConfigs.release }'
	);
}
writeFileSync(gradlePath, gradle, 'utf8');

// 3. Riviera icons & splash screens
if (existsSync(path.resolve('assets/icon.png')) && existsSync(path.resolve('assets/splash.png'))) {
	execFileSync(
		process.platform === 'win32' ? 'npx.cmd' : 'npx',
		['capacitor-assets', 'generate', '--android', '--splashBackgroundColor', '#f7f3ec'],
		{ stdio: 'inherit' }
	);
}

console.log(`configure-android: OK (versionName=${rawVersion}, versionCode=${versionCode})`);
