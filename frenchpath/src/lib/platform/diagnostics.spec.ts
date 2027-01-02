import { describe, expect, it } from 'vitest';
import {
	buildDiagnosticSummary,
	formatDiagnosticReport,
	resolvePublicFeedbackUrl
} from './diagnostics';

describe('resolvePublicFeedbackUrl', () => {
	it('accepts valid https feedback form URLs', () => {
		expect(resolvePublicFeedbackUrl('https://tally.so/r/frenchpath')).toBe(
			'https://tally.so/r/frenchpath'
		);
		expect(resolvePublicFeedbackUrl('  https://docs.google.com/forms/d/e/123/viewform  ')).toBe(
			'https://docs.google.com/forms/d/e/123/viewform'
		);
	});

	it('rejects empty, non-https, credentialed, or unsafe URLs', () => {
		expect(resolvePublicFeedbackUrl('')).toBeNull();
		expect(resolvePublicFeedbackUrl(undefined)).toBeNull();
		expect(resolvePublicFeedbackUrl('http://insecure.example/form')).toBeNull();
		expect(resolvePublicFeedbackUrl('https://user:pass@tally.so/r/frenchpath')).toBeNull();
		expect(resolvePublicFeedbackUrl('https://user@tally.so/r/frenchpath')).toBeNull();
		expect(resolvePublicFeedbackUrl('javascript:alert(1)')).toBeNull();
		expect(resolvePublicFeedbackUrl('not a url')).toBeNull();
	});
});

describe('buildDiagnosticSummary & formatDiagnosticReport', () => {
	it('emits strictly allowlisted non-PII fields and drops any extra properties', () => {
		const polluted = {
			appVersion: '1.0.0-beta.3',
			dbVersion: 3,
			uiLanguage: 'hi',
			online: true,
			swControlled: true,
			storagePersisted: false,
			iosBrowserTab: true,
			viewportWidth: 390,
			viewportHeight: 844,
			// Simulated sensitive fields that must never survive into diagnostics
			passphrase: 'secret-sync-passphrase',
			lessonId: 'a2-unit-04',
			lastWrongAnswer: 'je suis 25 ans',
			searchQuery: 'immigration',
			email: 'learner@example.com'
		};

		const summary = buildDiagnosticSummary(polluted);
		expect(Object.keys(summary).sort()).toEqual([
			'appVersion',
			'dbVersion',
			'iosBrowserTab',
			'online',
			'storagePersisted',
			'swControlled',
			'uiLanguage',
			'viewport'
		]);
		expect(summary.viewport).toBe('390x844');

		const report = formatDiagnosticReport(summary);
		expect(report).toContain('appVersion: 1.0.0-beta.3');
		expect(report).toContain('dbVersion: 3');
		expect(report).not.toContain('secret-sync-passphrase');
		expect(report).not.toContain('a2-unit-04');
		expect(report).not.toContain('je suis 25 ans');
		expect(report).not.toContain('immigration');
		expect(report).not.toContain('learner@example.com');
	});
});
