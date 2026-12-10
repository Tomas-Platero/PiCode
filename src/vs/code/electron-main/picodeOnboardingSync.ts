/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved. Licensed under the MIT License.
 *--------------------------------------------------------------------------------------------*/

/** The existing sync engine, narrowed to the operations required for its initial merge. */
export interface OnboardingSyncDriver {
	create(): Promise<string>;
	merge(task: string): Promise<void>;
	conflicts(): Promise<readonly string[]>;
	accept(conflict: string, side: 'local' | 'remote'): Promise<void>;
	apply(task: string): Promise<void>;
	stop(task: string): Promise<void>;
	turnOn(): Promise<void>;
}

/** Keeps the initial merge separate from the user's decision to apply it. */
export class OnboardingSync {
	private phase: 'idle' | 'starting' | 'ready' | 'finishing' | 'applied' | 'enabled' | 'failed' = 'idle';
	private task: string | undefined;
	private readonly driver: OnboardingSyncDriver;

	constructor(driver: OnboardingSyncDriver) {
		this.driver = driver;
	}

	async start(): Promise<readonly string[]> {
		if (this.phase !== 'idle') {
			throw new Error('A sync is already in progress');
		}
		this.phase = 'starting';
		try {
			this.task = await this.driver.create();
			await this.driver.merge(this.task);
			const conflicts = await this.driver.conflicts();
			this.phase = 'ready';
			return conflicts;
		} catch (error) {
			if (this.task !== undefined) {
				try {
					await this.driver.stop(this.task);
				} catch {
					this.task = undefined;
					this.phase = 'failed';
					throw error;
				}
			}
			this.task = undefined;
			this.phase = 'idle';
			throw error;
		}
	}

	async finish(): Promise<void> {
		if (this.phase === 'applied') {
			this.phase = 'finishing';
			try {
				await this.driver.turnOn();
				this.phase = 'enabled';
			} catch (error) {
				this.phase = 'applied';
				throw error;
			}
			return;
		}
		if (this.phase !== 'ready' || this.task === undefined) {
			throw new Error('No sync is ready to apply');
		}
		const task = this.task;
		this.phase = 'finishing';
		try {
			if ((await this.driver.conflicts()).length > 0) {
				throw new Error('Resolve sync conflicts before continuing');
			}
		} catch (error) {
			this.phase = 'ready';
			throw error;
		}
		try {
			await this.driver.apply(task);
			this.task = undefined;
			this.phase = 'applied';
		} catch (error) {
			// Apply can have written some resources already. Do not retry the same preview.
			await this.driver.stop(task).catch(() => undefined);
			this.task = undefined;
			this.phase = 'failed';
			throw error;
		}
		await this.finish();
	}

	async resolve(conflict: string, side: 'local' | 'remote'): Promise<readonly string[]> {
		if (this.phase !== 'ready' || (side !== 'local' && side !== 'remote')) {
			throw new Error('No sync conflict is ready to resolve');
		}
		this.phase = 'finishing';
		try {
			if (!(await this.driver.conflicts()).includes(conflict)) {
				throw new Error('Sync conflict is no longer available');
			}
			await this.driver.accept(conflict, side);
			return await this.driver.conflicts();
		} finally {
			this.phase = 'ready';
		}
	}

	async cancel(): Promise<void> {
		if (this.phase !== 'ready' || this.task === undefined) {
			throw new Error('No sync is ready to cancel');
		}
		this.phase = 'finishing';
		try {
			await this.driver.stop(this.task);
			this.task = undefined;
			this.phase = 'idle';
		} catch (error) {
			this.task = undefined;
			this.phase = 'failed';
			throw error;
		}
	}
}
