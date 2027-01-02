// Public surface of the on-device data layer.
export * from './schema';
export {
	getDB,
	resetDatabase,
	DatabaseBlockedError,
	DatabaseNewerError,
	onDatabaseNotice,
	type DatabaseNoticeKind,
	readAtomically,
	writeAtomically,
	type WritableStore
} from './db';
export { isStorageQuotaError, isStorageUnavailableError } from './errors';
export * as progressRepo from './repositories/progress';
export * as srsRepo from './repositories/srs';
export * as reviewLogRepo from './repositories/reviewLog';
export * as settingsRepo from './repositories/settings';
export * as streakRepo from './repositories/streak';
export * as statsRepo from './repositories/stats';
export * as skillProfileRepo from './repositories/skillProfile';
export * as assessmentsRepo from './repositories/assessments';
export * as mistakesRepo from './repositories/mistakes';
export * as practiceProgressRepo from './repositories/practiceProgress';
