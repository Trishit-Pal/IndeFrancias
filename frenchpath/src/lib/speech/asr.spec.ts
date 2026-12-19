import { describe, it, expect, vi, beforeEach } from 'vitest';

const createModel = vi.fn();
const getModelUrl = vi.fn();
const releaseModelUrl = vi.fn();

vi.mock('vosk-browser', () => ({ createModel: (url: string) => createModel(url) }));
vi.mock('./modelSource', () => ({
	getModelUrl: () => getModelUrl(),
	releaseModelUrl: (url: string) => releaseModelUrl(url)
}));

// The model promise is module-level state, so each test imports a fresh copy of the module.
async function loadAsr() {
	vi.resetModules();
	return import('./asr');
}

describe('speech model loading', () => {
	beforeEach(() => {
		createModel.mockReset();
		getModelUrl.mockReset();
		releaseModelUrl.mockReset();
	});

	it('retries the load after a failure instead of remembering it', async () => {
		const { preloadAsr } = await loadAsr();
		getModelUrl.mockRejectedValueOnce(new Error('Speaking pack not downloaded yet.'));
		await expect(preloadAsr()).rejects.toThrow('Speaking pack not downloaded yet.');
		expect(createModel).not.toHaveBeenCalled();

		getModelUrl.mockResolvedValueOnce('blob:model');
		createModel.mockResolvedValueOnce({ id: 'model' });
		await expect(preloadAsr()).resolves.toBeUndefined();
		expect(createModel).toHaveBeenCalledTimes(1);
		expect(createModel).toHaveBeenCalledWith('blob:model');
	});

	it('retries after the model itself fails to start', async () => {
		const { preloadAsr } = await loadAsr();
		getModelUrl.mockResolvedValue('blob:model');
		createModel.mockRejectedValueOnce(new Error('worker error'));
		await expect(preloadAsr()).rejects.toThrow('worker error');

		createModel.mockResolvedValueOnce({ id: 'model' });
		await expect(preloadAsr()).resolves.toBeUndefined();
		expect(createModel).toHaveBeenCalledTimes(2);
	});

	it('creates the model once for repeated successful loads', async () => {
		const { preloadAsr } = await loadAsr();
		getModelUrl.mockResolvedValue('blob:model');
		createModel.mockResolvedValue({ id: 'model' });
		await preloadAsr();
		await preloadAsr();
		expect(createModel).toHaveBeenCalledTimes(1);
		expect(getModelUrl).toHaveBeenCalledTimes(1);
	});

	it('revokes the model URL once createModel resolves', async () => {
		const { preloadAsr } = await loadAsr();
		getModelUrl.mockResolvedValue('blob:model');
		let finishLoad!: (model: object) => void;
		createModel.mockReturnValue(
			new Promise((resolve) => {
				finishLoad = resolve;
			})
		);
		const loading = preloadAsr();
		await vi.waitFor(() => expect(createModel).toHaveBeenCalled());
		// Still loading: the worker may be reading the blob, so it must stay alive.
		expect(releaseModelUrl).not.toHaveBeenCalled();
		finishLoad({ id: 'model' });
		await loading;
		expect(releaseModelUrl).toHaveBeenCalledTimes(1);
		expect(releaseModelUrl).toHaveBeenCalledWith('blob:model');
	});

	it('revokes the model URL when createModel fails', async () => {
		const { preloadAsr } = await loadAsr();
		getModelUrl.mockResolvedValue('blob:model');
		createModel.mockRejectedValueOnce(new Error('worker error'));
		await expect(preloadAsr()).rejects.toThrow('worker error');
		expect(releaseModelUrl).toHaveBeenCalledWith('blob:model');
	});
});
