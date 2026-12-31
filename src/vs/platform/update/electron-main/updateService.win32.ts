/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { ChildProcess, spawn, spawnSync } from 'child_process';
import { app } from 'electron';
import { unlinkSync, writeFileSync } from 'fs';
import { cp, mkdir, mkdtemp, readFile, unlink } from 'fs/promises';
import * as originalFs from 'original-fs';
import { release, tmpdir } from 'os';
import { Delayer, ProcessTimeRunOnceScheduler, timeout } from '../../../base/common/async.js';
import { VSBuffer } from '../../../base/common/buffer.js';
import { CancellationToken, CancellationTokenSource } from '../../../base/common/cancellation.js';
import { extract } from '../../../base/node/zip.js';
import { memoize } from '../../../base/common/decorators.js';
import { isCancellationError } from '../../../base/common/errors.js';
import * as path from '../../../base/common/path.js';
import { basename } from '../../../base/common/path.js';
import { transform } from '../../../base/common/stream.js';
import { URI } from '../../../base/common/uri.js';
import { checksum } from '../../../base/node/crypto.js';
import * as pfs from '../../../base/node/pfs.js';
import { killTree } from '../../../base/node/processes.js';
import { getWindowsRelease } from '../../../base/node/windowsVersion.js';
import { IConfigurationService } from '../../configuration/common/configuration.js';
import { IEnvironmentMainService } from '../../environment/electron-main/environmentMainService.js';
import { memoryFolderOf, stopEnginesInside, systemMemoryEngines } from './picodeMemoryEngine.js';
import { dataFolderOf, stopIntercomBrokers, systemBrokerProcesses } from './picodeIntercomBroker.js';
import { IFileService } from '../../files/common/files.js';
import { ILifecycleMainService, IRelaunchHandler, IRelaunchOptions, LifecycleMainPhase } from '../../lifecycle/electron-main/lifecycleMainService.js';
import { ILogService } from '../../log/common/log.js';
import { IMeteredConnectionService } from '../../meteredConnection/common/meteredConnection.js';
import { INativeHostMainService } from '../../native/electron-main/nativeHostMainService.js';
import { IProductService } from '../../product/common/productService.js';
import { IRequestService, NO_FETCH_TELEMETRY } from '../../request/common/request.js';
import { IApplicationStorageMainService } from '../../storage/electron-main/storageMainService.js';
import { ITelemetryService } from '../../telemetry/common/telemetry.js';
import { AvailableForDownload, DisablementReason, IUpdate, State, StateType, Target, UpdateType } from '../common/update.js';
import { removeLeftoverStagings, removeStagedFolder } from '../node/archiveStaging.js';
import { deltaSteps } from '../node/deltaChain.js';
import { applyDelta, DeltaError, IDeltaManifest, readManifest, writeInstallTarget } from '../node/deltaPackage.js';
import { couldNotPlaceUpdate, failedUpdate, forgetStagedUpdate, IStagedUpdate, keepInstallerFiles, readStagedUpdate, rememberStagedUpdate } from '../node/stagedUpdate.js';
import { isPlainStart } from '../../window/electron-main/picodeBackground.js';
import { AbstractUpdateService, createUpdateURL, IUpdateURLOptions } from './abstractUpdateService.js';
import { getRelaunchArguments } from './updateRelaunchArguments.js';
import { archiveSwapCommand, archiveSwapScript, archiveSwapScriptPath } from './archiveSwapScript.js';
import { isInnoSetupInstall } from './win32UpdateType.js';

interface IAvailableUpdate {
	packagePath: string;
	updateFilePath?: string;
	/** File path used to signal the Inno Setup installer to cancel */
	cancelFilePath?: string;
	/** The Inno Setup process that is applying the update in the background */
	updateProcess?: ChildProcess;
	/** The folder the new build was prepared in, swapped into place on relaunch. */
	stagingDir?: string;
}

const RELAUNCH_ARGUMENTS_FILE_PREFIX = 'relaunch-args-';

let _updateType: UpdateType | undefined = undefined;
function getUpdateType(): UpdateType {
	if (typeof _updateType === 'undefined') {
		if (isInnoSetupInstall()) {
			_updateType = UpdateType.Setup;
		} else if (path.basename(path.normalize(path.join(process.execPath, '..', '..'))) === 'Program Files') {
			_updateType = UpdateType.WindowsInstaller;
		} else {
			_updateType = UpdateType.Archive;
		}
	}

	return _updateType;
}

export class Win32UpdateService extends AbstractUpdateService implements IRelaunchHandler {

	private availableUpdate: IAvailableUpdate | undefined;
	private updateCancellationTokenSource: CancellationTokenSource | undefined;
	/** Cancels an in-flight check/download chain (e.g. when updates are disabled at runtime). */
	private checkCancellationTokenSource: CancellationTokenSource | undefined;
	/** Settles when the in-flight check/download chain has fully unwound; used by the cancel path. */
	private checkPromise: Promise<unknown> | undefined;

	private readonly readyMutexName: string;
	private readonly updatingMutexName: string;
	private readonly setupMutexName: string;

	private get cachePathSync(): string {
		return path.join(tmpdir(), `${this.productService.applicationName}-${this.productService.quality}-${this.productService.target}-${process.arch}`);
	}

	@memoize
	get cachePath(): Promise<string> {
		const result = this.cachePathSync;
		return mkdir(result, { recursive: true }).then(() => result);
	}

	/** Settles once the copies earlier updates left behind are gone. */
	private leftoversRemoved: Promise<void> = Promise.resolve();

	/** An installed copy whose folder could not be replaced goes back to its installer. */
	private useInstaller = false;

	/**
	 * Portable or installed, PiCode updates the same way: the new build is prepared beside the app,
	 * takes its place when PiCode closes, and the previous one comes back if it does not start.
	 */
	private get swapsFolder(): boolean {
		return getUpdateType() === UpdateType.Archive || (this.isInstalledForUser && !this.useInstaller);
	}

	private get isInstalledForUser(): boolean {
		return getUpdateType() === UpdateType.Setup && this.productService.target === 'user';
	}

	/** Something keeps this copy's folder in use, so moving it did not work last time. */
	@memoize
	private get couldNotPlace(): boolean {
		return couldNotPlaceUpdate(path.dirname(process.execPath), this.productService.commit);
	}

	@memoize
	private get mutex(): Promise<typeof import('@vscode/windows-mutex')> {
		return import('@vscode/windows-mutex');
	}

	constructor(
		@ILifecycleMainService lifecycleMainService: ILifecycleMainService,
		@IConfigurationService configurationService: IConfigurationService,
		@ITelemetryService telemetryService: ITelemetryService,
		@IEnvironmentMainService environmentMainService: IEnvironmentMainService,
		@IRequestService requestService: IRequestService,
		@ILogService logService: ILogService,
		@IFileService private readonly fileService: IFileService,
		@INativeHostMainService private readonly nativeHostMainService: INativeHostMainService,
		@IProductService productService: IProductService,
		@IApplicationStorageMainService applicationStorageMainService: IApplicationStorageMainService,
		@IMeteredConnectionService meteredConnectionService: IMeteredConnectionService,
	) {
		super(lifecycleMainService, configurationService, environmentMainService, requestService, logService, productService, telemetryService, applicationStorageMainService, meteredConnectionService, true);

		this.readyMutexName = `${productService.win32MutexName}-ready`;
		this.updatingMutexName = `${productService.win32MutexName}-updating`;
		this.setupMutexName = `${productService.win32MutexName}setup`;

		lifecycleMainService.setRelaunchHandler(this);

		// PiCode: an update staged in the background is finished by the installer once this process
		// quits, without passing through `doQuitAndInstall`. The memory engine running from this
		// installation would keep its files open and the installer would stop at "Access denied", so
		// with an update waiting it is closed on quit too — only the one inside the folder being replaced.
		this._register(lifecycleMainService.onWillShutdown(() => {
			if (this.state.type === StateType.Ready) {
				this.stopMemoryEngine();
			}
		}));

		this.useInstaller = this.couldNotPlace && this.isInstalledForUser;
		if (this.swapsFolder) {
			this.leftoversRemoved = this.confirmUpdateStarted().then(() => this.removeLeftovers());
		}
	}

	handleRelaunch(options?: IRelaunchOptions): boolean {
		if (options?.addArgs || options?.removeArgs) {
			return false; // we cannot apply an update and restart with different args
		}

		if (this.state.type !== StateType.Ready || !this.availableUpdate) {
			return false; // we only handle the relaunch when we have a pending update
		}

		this.logService.trace('update#handleRelaunch(): running raw#quitAndInstall()');
		this.doQuitAndInstall();

		return true;
	}

	protected override async initialize(): Promise<void> {
		if (this.productService.win32VersionedUpdate) {
			const cachePath = await this.cachePath;
			app.setPath('appUpdate', cachePath);
			await this.unlink(path.join(cachePath, 'session-ending.flag'));
		}

		// Send telemetry
		type WindowsUpdateInitEvent = {
			osRelease: string;
			osNodeRelease: string;
		};
		type WindowsUpdateInitClassification = {
			osRelease: { classification: 'SystemMetaData'; purpose: 'FeatureInsight'; comment: 'The Windows OS release version from registry.' };
			osNodeRelease: { classification: 'SystemMetaData'; purpose: 'FeatureInsight'; comment: 'The Windows OS release version from os.release().' };
			owner: 'dmitriv';
			comment: 'Tracks Windows OS release information during update initialization.';
		};
		const osRelease = await getWindowsRelease();
		const osNodeRelease = release();
		this.telemetryService.publicLog2<WindowsUpdateInitEvent, WindowsUpdateInitClassification>('windowsUpdateInit', { osRelease, osNodeRelease });

		if (this.productService.target === 'user' && await this.nativeHostMainService.isAdmin(undefined)) {
			this.setState(State.Disabled(DisablementReason.RunningAsAdmin));
			this.logService.info('update#ctor - updates are disabled due to running as Admin in user setup');
			return;
		}

		await super.initialize();
	}

	protected override async postInitialize(): Promise<void> {
		if (this.swapsFolder && this.state.type === StateType.Idle) {
			const staged = await readStagedUpdate(path.dirname(process.execPath), path.basename(process.execPath), this.productService.version);
			if (staged) {
				this.availableUpdate = { packagePath: staged.stagingDir, stagingDir: staged.stagingDir };
				this.setState(State.Ready(staged.update, false, false));
			}
		}
		if (!this.productService.win32VersionedUpdate) {
			return;
		}
		// Check for pending update from previous session
		// This can happen if the app is quit right after the update has been
		// downloaded and before the update has been applied.
		const exePath = app.getPath('exe');
		const exeDir = path.dirname(exePath);
		const updatingVersionPath = path.join(exeDir, 'updating_version');
		if (await pfs.Promises.exists(updatingVersionPath)) {
			try {
				const updateType = getUpdateType();
				const updatingVersion = (await readFile(updatingVersionPath, 'utf8')).trim();
				this.logService.info(`update#doCheckForUpdates - application was updating to version ${updatingVersion}`);
				const updatePackagePath = await this.getUpdatePackagePath(updatingVersion, updateType);
				if (await pfs.Promises.exists(updatePackagePath)) {
					await this._applySpecificUpdate(updatePackagePath, updatingVersion);
					this.logService.info(`update#doCheckForUpdates - successfully applied update to version ${updatingVersion}`);
				}
			} catch (e) {
				this.logService.error(`update#doCheckForUpdates - could not read ${updatingVersionPath}`, e);
			} finally {
				// updatingVersionPath will be deleted by inno setup.
			}
		} else {
			await this.collectGarbage();
		}
	}

	private async collectGarbage(): Promise<void> {
		if (!this.productService.win32VersionedUpdate) {
			return;
		}

		const fastUpdatesEnabled = getUpdateType() === UpdateType.Setup && this.configurationService.getValue('update.enableWindowsBackgroundUpdates');
		// GC for background updates in system setup happens via inno_setup since it requires elevated permissions.
		if (!fastUpdatesEnabled || this.productService.target !== 'user' || !this.productService.commit) {
			return;
		}

		const exePath = app.getPath('exe');
		const exeDir = path.dirname(exePath);
		const versionedResourcesFolder = this.productService.commit.substring(0, 10);
		const innoUpdater = path.join(exeDir, versionedResourcesFolder, 'tools', 'inno_updater.exe');
		const exeName = basename(exePath);
		await new Promise<void>(resolve => {
			const child = spawn(innoUpdater, ['--gc', exePath, versionedResourcesFolder, exeName], {
				stdio: ['ignore', 'ignore', 'ignore'],
				windowsHide: true,
				timeout: 2 * 60 * 1000
			});
			// Resolve on 'error' too (missing inno_updater / permission denied) so the awaited promise always settles.
			child.once('error', err => {
				this.logService.error('update#collectGarbage - failed to spawn inno_updater', err);
				resolve();
			});
			child.once('exit', () => resolve());
		});
	}

	protected buildUpdateFeedUrl(quality: string, _options?: IUpdateURLOptions): string | undefined {
		let target: Target;

		if (this.swapsFolder) {
			return createUpdateURL(this.productService, quality, process.platform, process.arch, 'archive');
		}

		switch (getUpdateType()) {
			case UpdateType.WindowsInstaller:
				target = 'msi';
				break;
			default:
				if (this.productService.target === 'user') {
					target = 'user';
				}
				else {
					target = 'system';
				}
		}

		return createUpdateURL(this.productService, quality, process.platform, process.arch, target);
	}

	protected doCheckForUpdates(explicit: boolean, pendingVersion?: string): void {
		if (!this.quality) {
			return;
		}

		// Only set CheckingForUpdates if we're not already in Overwriting state
		if (this.state.type !== StateType.Overwriting) {
			this.setState(State.CheckingForUpdates(explicit));
		}

		// Track this check/download chain so it can be cancelled if updates are disabled at runtime.
		this.checkCancellationTokenSource?.dispose(true);
		const cts = this.checkCancellationTokenSource = new CancellationTokenSource();
		const token = cts.token;

		const internalOrg = this.getInternalOrg();
		const background = !explicit && !internalOrg;
		const url = this.buildUpdateFeedUrl(this.quality, { background, internalOrg });

		if (!url) {
			this.setState(State.Idle(UpdateType.Archive));
			return;
		}

		this.logService.info('update#doCheckForUpdates', { url, explicit, background });

		const promise = this._isLatestVersion(url, explicit, pendingVersion)
			.then(async (result) => {
				const updateType = getUpdateType();
				const swapsFolder = this.swapsFolder;

				if (token.isCancellationRequested) {
					return Promise.resolve(null);
				}

				if (!result) {
					// If we were checking for an overwrite update and found nothing newer,
					// restore the Ready state with the pending update
					if (this.state.type === StateType.Overwriting) {
						this._overwrite = false;
						this.setState(State.Ready(this.state.update, this.state.explicit, false));
					} else {
						this.setState(State.Idle(updateType, undefined, explicit || undefined));
					}
					return Promise.resolve(null);
				}

				const { lastest, update } = result;

				if(lastest) {
					this.setState(State.Idle(updateType, undefined, explicit || undefined));
					return Promise.resolve(null);
				}

				// A build that did not come up is offered again only to someone who asks for it.
				if (!explicit && swapsFolder && await failedUpdate(path.dirname(process.execPath)) === update.version) {
					this.logService.warn(`update#doCheckForUpdates: ${update.version} did not start here before; waiting for the next one`);
					this.setState(State.Idle(updateType));
					return null;
				}

				if (updateType === UpdateType.Archive) {
					// The portable build updates itself like the installed one: the zip is
					// downloaded, verified and extracted here, and "Restart to update"
					// swaps the folders (see doQuitAndInstall). No browser detour.
				} else if (this.deferAutomaticDownload(update, explicit)) {
					return Promise.resolve(null);
				}

				const startTime = Date.now();
				this.setState(State.Downloading(update, explicit, this._overwrite, 0, undefined, startTime));

				const downloadFull = () => this.cleanup(update.version).then(() => {
					return this.getUpdatePackagePath(update.version, swapsFolder ? UpdateType.Archive : updateType).then(updatePackagePath => {
						return pfs.Promises.exists(updatePackagePath).then(exists => {
							if (exists) {
								return Promise.resolve(updatePackagePath);
							}

							if (this.deferAutomaticDownload(update, explicit)) {
								return undefined;
							}

							const downloadPath = `${updatePackagePath}.tmp`;

							return this.requestService.request({ url: update.url, callSite: NO_FETCH_TELEMETRY }, token)
								.then(context => {
									// Get total size from Content-Length header
									const contentLengthHeader = context.res.headers['content-length'];
									const contentLength = typeof contentLengthHeader === 'string' ? contentLengthHeader : undefined;
									const totalBytes = contentLength ? parseInt(contentLength, 10) : undefined;

									// Track downloaded bytes and update state periodically using Delayer
									let downloadedBytes = 0;
									const progressDelayer = new Delayer<void>(500);
									const progressStream = transform<VSBuffer, VSBuffer>(
										context.stream,
										{
											data: data => {
												downloadedBytes += data.byteLength;
												progressDelayer.trigger(() => {
													this.setState(State.Downloading(update, explicit, this._overwrite, downloadedBytes, totalBytes, startTime));
												});
												return data;
											}
										},
										chunks => VSBuffer.concat(chunks)
									);

									return this.fileService.writeFile(URI.file(downloadPath), progressStream)
										.finally(() => progressDelayer.dispose());
								})
								.then(update.sha256hash ? () => checksum(downloadPath, update.sha256hash) : () => undefined)
								.then(() => pfs.Promises.rename(downloadPath, updatePackagePath, false /* no retry */))
								.then(() => updatePackagePath);
						});
					}).then(async packagePath => {
						if (!packagePath || token.isCancellationRequested) {
							return;
						}

						this.availableUpdate = { packagePath };
						this.saveUpdateMetadata(update);

						if (swapsFolder) {
							// The extracted copy is staged beside the running folder and the
							// swap happens once this process has quit.
							try {
								await this.prepareArchiveUpdate(packagePath, update);
							} catch (error) {
								if (!this.isInstalledForUser) {
									throw error;
								}
								// Somewhere PiCode may not write beside itself: its installer still can.
								this.logService.warn('update#doCheckForUpdates: the update could not be prepared beside the app; using the installer', error);
								this.useInstaller = true;
								this.doCheckForUpdates(explicit, pendingVersion);
								return;
							}
							this.setState(State.Ready(update, explicit, this._overwrite));
							return;
						}

						this.setState(State.Downloaded(update, explicit, this._overwrite));

						const fastUpdatesEnabled = this.configurationService.getValue('update.enableWindowsBackgroundUpdates');
						if (fastUpdatesEnabled && this.productService.target === 'user') {
							this.doApplyUpdate();
						} else {
							this.setState(State.Ready(update, explicit, this._overwrite));
						}
					});
				});

				// A copy the small packages lead from takes them; anything that goes wrong
				// falls back to the full download, so the person always ends up updated or
				// untouched.
				if (swapsFolder && (update.delta || update.deltas)) {
					return this.tryDeltaUpdate(update, explicit, token).then(done => done ? undefined : downloadFull());
				}
				return downloadFull();
			})
			.then(undefined, (error) => {
				// The chain was cancelled because updates are being disabled; leave state to the disable flow.
				if (token.isCancellationRequested || isCancellationError(error)) {
					return;
				}

				this.logService.error(error);

				// only show message when explicitly checking for updates
				const message: string | undefined = explicit ? (error.message || error) : undefined;

				// If we were checking for an overwrite update and it failed,
				// restore the Ready state with the pending update
				if (this.state.type === StateType.Overwriting) {
					this._overwrite = false;
					this.setState(State.Ready(this.state.update, this.state.explicit, false));
				} else {
					this.setState(State.Idle(getUpdateType(), message));
				}
			});

		this.checkPromise = promise;

		promise.finally(() => {
			if (this.checkCancellationTokenSource === cts) {
				this.checkCancellationTokenSource = undefined;
			}
			if (this.checkPromise === promise) {
				this.checkPromise = undefined;
			}
			cts.dispose();
		});
	}

	protected override async doDownloadUpdate(state: AvailableForDownload): Promise<void> {
		if (state.update.url) {
			this.nativeHostMainService.openExternal(undefined, state.update.url);
		}
		this.setState(State.Idle(getUpdateType()));
	}

	/**
	 * Stages a full update: the verified zip is extracted into a
	 * folder beside the running one, and a swap script is written next to it. On
	 * relaunch the script waits for this process to exit, renames the running
	 * folder aside, moves the staged copy in its place, carries the portable
	 * profile (`data/`) across, starts the new build and cleans up after itself.
	 */
	private async prepareArchiveUpdate(packagePath: string, update: IUpdate): Promise<void> {
		const appDir = path.dirname(process.execPath);
		let stagingDir = `${appDir}.update`;
		await this.leftoversRemoved;
		try {
			// A staging left behind by a cancelled or failed update is the stale
			// version's contents; the new extraction must start from nothing. If
			// something still holds files in it (EBUSY: a process started from that
			// stale copy, antivirus), stage in a fresh sibling folder instead of
			// failing the whole update.
			try {
				await removeStagedFolder(stagingDir, originalFs.promises);
			} catch (error) {
				this.logService.warn(`update#prepareArchiveUpdate: the previous staging is locked, using a fresh folder`, error);
				stagingDir = `${appDir}.update-${Date.now()}`;
			}
			// Electron's fs intercepts every path whose last segment ends in
			// `.asar` and treats it as an archive — the staged pack carries
			// `node_modules.asar`, and writing it extracted needs the real
			// filesystem, not an asar parse. This is the documented escape hatch.
			// The zip reader itself is imported lazily from inside that same
			// archive, so it loads BEFORE the hatch closes: with noAsar set, its
			// own import cannot even read node_modules.asar.
			await import('yauzl');
			const noAsar = process.noAsar;
			process.noAsar = true;
			try {
				await extract(packagePath, stagingDir, {}, CancellationToken.None);
				if (this.isInstalledForUser) {
					await writeInstallTarget(stagingDir, 'user');
					await keepInstallerFiles(appDir, stagingDir);
				}
			} finally {
				process.noAsar = noAsar;
			}
			await this.finishArchiveStaging(packagePath, appDir, stagingDir, update);
		} catch (error) {
			this.logService.error('update#prepareArchiveUpdate: failed to stage the update', error);
			this.availableUpdate = undefined;
			await removeStagedFolder(stagingDir, originalFs.promises).catch(() => { });
			throw error; // the caller's error path reports it and falls back to Idle
		}
	}

	/** The last step of staging, shared by the full and the small update: checks it and leaves it pending. */
	private async finishArchiveStaging(packagePath: string, appDir: string, stagingDir: string, update: IUpdate): Promise<void> {
		const exeName = path.basename(process.execPath);
		if (!await pfs.Promises.exists(path.join(stagingDir, exeName))) {
			throw new Error(`the update does not carry ${exeName}`);
		}
		this.availableUpdate = { packagePath, stagingDir };
		await rememberStagedUpdate(appDir, { stagingDir, update }).catch(error => this.logService.warn('update#prepareArchiveUpdate: the staged update will not be remembered', error));
		this.logService.info(`update#prepareArchiveUpdate: the update is staged in ${stagingDir}`);
	}

	/**
	 * The small update: a copy of this installation with only the changed files replaced, one package
	 * per release between this one and the new one. Returns `false` — never throws — whenever it
	 * cannot be used, so the caller downloads the full build instead. Each package must be signed
	 * (when the product carries a key) and finds exactly the release it was made for.
	 */
	private async tryDeltaUpdate(update: IUpdate, explicit: boolean, token: CancellationToken): Promise<boolean> {
		const steps = deltaSteps(update, this.productService.picodeVersion);
		if (!steps) {
			return false;
		}

		const appDir = path.dirname(process.execPath);
		const stagingDir = `${appDir}.update`;
		const cachePath = await this.cachePath;
		let workDir: string | undefined;
		await this.leftoversRemoved;
		try {
			await removeStagedFolder(stagingDir, originalFs.promises);
			workDir = await mkdtemp(path.join(cachePath, 'delta-'));

			// Every package is downloaded and proven before anything is copied.
			const packages: { readonly folder: string; readonly manifest: IDeltaManifest }[] = [];
			await import('yauzl'); // loaded before the asar hatch closes, as in prepareArchiveUpdate
			for (const step of steps) {
				const zip = path.join(workDir, `${packages.length}.zip`);
				const folder = path.join(workDir, String(packages.length));
				const context = await this.requestService.request({ url: step.url, callSite: NO_FETCH_TELEMETRY }, token);
				await this.fileService.writeFile(URI.file(zip), context.stream);
				await checksum(zip, step.sha256hash);
				const noAsar = process.noAsar;
				process.noAsar = true;
				try {
					await extract(zip, folder, {}, CancellationToken.None);
				} finally {
					process.noAsar = noAsar;
				}
				const manifest = await readManifest(folder, this.productService.hotfixPublicKey);
				if (manifest.from !== step.from || manifest.to !== step.to) {
					throw new DeltaError('manifest', `the package goes from ${manifest.from} to ${manifest.to}, not from ${step.from} to ${step.to}`);
				}
				packages.push({ folder, manifest });
			}

			// Electron's fs reads any path ending in `.asar` as an archive; the copy
			// needs the plain files, exactly as extracting a full build does.
			const noAsar = process.noAsar;
			process.noAsar = true;
			try {
				await cp(appDir, stagingDir, { recursive: true, filter: source => path.normalize(source) !== path.join(appDir, 'data') });
				for (const { folder, manifest } of packages) {
					await applyDelta({ targetDir: stagingDir, deltaDir: folder, manifest, expectedFrom: manifest.from, installTarget: this.isInstalledForUser ? 'user' : undefined });
				}
			} finally {
				process.noAsar = noAsar;
			}

			if (token.isCancellationRequested) {
				throw new Error('cancelled');
			}
			await this.finishArchiveStaging(stagingDir, appDir, stagingDir, update);
			this.saveUpdateMetadata(update);
			this.setState(State.Ready(update, explicit, this._overwrite));
			this.logService.info(`update#tryDeltaUpdate: small update ready (${steps.map(step => step.to).join(', ')}; ${packages.reduce((sum, { manifest }) => sum + manifest.files.length, 0)} files changed)`);
			return true;
		} catch (error) {
			const reason = error instanceof DeltaError ? `${error.code}: ${error.message}` : String(error);
			this.logService.warn(`update#tryDeltaUpdate: the small update was not used (${reason}); downloading the full build`);
			this.availableUpdate = undefined;
			await removeStagedFolder(stagingDir, originalFs.promises).catch(() => { });
			return false;
		} finally {
			if (workDir) {
				await removeStagedFolder(workDir, originalFs.promises).catch(() => { });
			}
		}
	}

	/**
	 * After an update the swap script waits for proof that the new build came up. The proof is
	 * this: the build has been running for a while with its window open, and it deletes the
	 * `update-verify` flag the script left and writes `data/.update-ok`. Without it the script
	 * puts the previous build back.
	 */
	private async confirmUpdateStarted(): Promise<void> {
		const appDir = path.dirname(process.execPath);
		const flag = path.join(appDir, 'update-verify');
		if (!await pfs.Promises.exists(flag)) {
			return;
		}
		await this.lifecycleMainService.when(LifecycleMainPhase.Eventually);
		try {
			await mkdir(path.join(appDir, 'data'), { recursive: true });
			await pfs.Promises.writeFile(path.join(appDir, 'data', '.update-ok'), 'ok');
			await this.unlink(flag);
			this.tellWindowsTheVersion();
		} catch (error) {
			this.logService.error('update#confirmUpdateStarted: could not confirm the update', error);
		}
	}

	/** "Installed apps" in Windows shows the version the installer wrote; an update without it says so here. */
	private tellWindowsTheVersion(): void {
		const appId = (process.arch === 'arm64' ? this.productService.win32arm64UserAppId : this.productService.win32x64UserAppId)?.replace(/^\{\{/, '{');
		if (!this.isInstalledForUser || !appId) {
			return;
		}
		const key = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${appId}_is1`;
		const reg = path.join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'reg.exe');
		// Only an entry that exists is changed: creating one would list a program nobody installed.
		if (spawnSync(reg, ['query', key, '/v', 'DisplayVersion'], { windowsHide: true, stdio: 'ignore' }).status === 0) {
			spawnSync(reg, ['add', key, '/v', 'DisplayVersion', '/d', this.productService.version, '/f'], { windowsHide: true, stdio: 'ignore' });
		}
	}

	/**
	 * Applies an update that was ready when PiCode was last closed, before any window opens. Returns
	 * whether PiCode is quitting for it. Only on a plain start: with a file, a folder or a link to
	 * open, that comes first and the update waits for "Restart to update".
	 */
	async applyStagedUpdateAtStartup(): Promise<boolean> {
		if (!this.swapsFolder || this.couldNotPlace || !this.environmentMainService.isBuilt || this.environmentMainService.disableUpdates || !isPlainStart(process.argv)
			|| this.configurationService.getValue('update.mode') === 'none') {
			return false;
		}
		const appDir = path.dirname(process.execPath);
		const staged = await readStagedUpdate(appDir, path.basename(process.execPath), this.productService.version);
		if (!staged || (this.isInstalledForUser && await this.nativeHostMainService.isAdmin(undefined))) {
			return false;
		}
		// Forgotten first: a swap that cannot be done must not be tried again on every start.
		await forgetStagedUpdate(appDir);
		this.stopMemoryEngine();
		this.stopIntercomBroker();
		return this.startArchiveSwap(staged);
	}

	/**
	 * Deletes the copies earlier updates left beside the app, about 900 MB each. It runs once per
	 * start, before anything new is staged: staging an update waits for it.
	 */
	private async removeLeftovers(): Promise<void> {
		try {
			await this.lifecycleMainService.when(LifecycleMainPhase.Eventually);
			const appDir = path.dirname(process.execPath);
			if (await readStagedUpdate(appDir, path.basename(process.execPath), this.productService.version)) {
				return; // that copy is the update waiting to be applied
			}
			await forgetStagedUpdate(appDir);
			const removed = await removeLeftoverStagings(path.dirname(appDir), path.basename(appDir), originalFs.promises,
				(name, error) => this.logService.warn(`update#removeLeftovers: ${name} could not be deleted`, error));
			if (removed.length > 0) {
				this.logService.info(`update#removeLeftovers: deleted ${removed.join(', ')}`);
			}
		} catch (error) {
			this.logService.warn('update#removeLeftovers: could not look for earlier copies', error);
		}
	}

	protected override resumeDeferredDownload(): void {
		this.setState(State.Idle(getUpdateType()));
		void this.checkForUpdates(false);
	}

	private async getUpdatePackagePath(version: string, type: UpdateType): Promise<string> {
		const cachePath = await this.cachePath;
		const extension = type === UpdateType.WindowsInstaller ? 'msi' : type === UpdateType.Archive ? 'zip' : 'exe';

		return path.join(cachePath, `${this.productService.nameShort.replaceAll(/\s/g, '')}-${this.productService.quality}-${version}.${extension}`);
	}

	private async cleanup(exceptVersion: string | null = null): Promise<void> {
		const relaunchArgumentsFileName = exceptVersion ? `${RELAUNCH_ARGUMENTS_FILE_PREFIX}${exceptVersion}` : undefined;
		const filter = exceptVersion
			? (one: string) => one !== relaunchArgumentsFileName && !(new RegExp(`${this.productService.quality}-${exceptVersion}\\.(exe|msi|zip)$`).test(one))
			: () => true;

		const cachePath = await this.cachePath;
		const versions = await pfs.Promises.readdir(cachePath);

		const promises = versions.filter(filter).map(one => this.unlink(path.join(cachePath, one)));
		await Promise.all(promises);
	}

	protected override async doApplyUpdate(): Promise<void> {
		if (this.state.type !== StateType.Downloaded) {
			return Promise.resolve(undefined);
		}

		if (!this.availableUpdate) {
			return Promise.resolve(undefined);
		}

		const update = this.state.update;
		const explicit = this.state.explicit;
		this.setState(State.Updating(update, explicit));

		const cachePath = await this.cachePath;
		const sessionEndFlagPath = path.join(cachePath, 'session-ending.flag');
		const cancelFilePath = path.join(cachePath, `cancel.flag`);
		const progressFilePath = path.join(cachePath, `update-progress`);
		this.availableUpdate.updateFilePath = path.join(cachePath, `CodeSetup-${this.productService.quality}-${update.version}.flag`);
		this.availableUpdate.cancelFilePath = cancelFilePath;

		const mutex = await this.mutex;
		const skippedSpawn = this.isInstallerActive(mutex);

		// Skip the spawn if another Inno Setup is already running for this product (background update or a manual installer);
		// otherwise Inno's "Setup is already running" modal pops up. The `-ready` mutex poll below still advances our state when it finishes.
		if (skippedSpawn) {
			this.logService.info('update#doApplyUpdate: another instance is already running setup, waiting for it to finish');
		} else {
			await this.unlink(cancelFilePath);
			await this.unlink(progressFilePath);
			await pfs.Promises.writeFile(this.availableUpdate.updateFilePath, 'flag');

			let child: ChildProcess;

			const type = getUpdateType();

			if (type === UpdateType.WindowsInstaller) {
				this.logService.info(`update#doApplyUpdate - msiexec.exe /i ${this.availableUpdate.packagePath}`);

				child = spawn('msiexec.exe', ['/i', this.availableUpdate.packagePath], {
					detached: true,
					stdio: ['ignore', 'ignore', 'ignore'],
					windowsVerbatimArguments: true,
					env: { ...process.env, __COMPAT_LAYER: 'RunAsInvoker' }
				});
			} else {
				const installerArgs = [
					'/verysilent',
					'/log',
					`/update="${this.availableUpdate.updateFilePath}"`,
					`/progress="${progressFilePath}"`,
					`/sessionend="${sessionEndFlagPath}"`,
					`/cancel="${cancelFilePath}"`,
					'/nocloseapplications',
					'/mergetasks=runcode,!desktopicon,!quicklaunchicon'
				];

				// The restarting instance populates this file immediately before releasing the installer.
				const relaunchArgsFilePath = this.getRelaunchArgumentsFilePath(cachePath, update.version);
				installerArgs.push(`/relaunchargs="${relaunchArgsFilePath}"`);

				child = spawn(this.availableUpdate.packagePath,
					installerArgs,
					{
						detached: true,
						stdio: ['ignore', 'ignore', 'ignore'],
						windowsVerbatimArguments: true,
						env: { ...process.env, __COMPAT_LAYER: 'RunAsInvoker' }
					}
				);
			}

			// Track the process so we can cancel it if needed
			this.availableUpdate.updateProcess = child;

			child.once('exit', () => {
				this.availableUpdate = undefined;
				this.setState(State.Idle(getUpdateType()));
			});
		}

		this.updateCancellationTokenSource?.dispose(true);
		const cts = this.updateCancellationTokenSource = new CancellationTokenSource();
		const token = cts.token;

		const poll = async () => {
			// If we skipped the spawn, the foreign installer was active when we started; treat that as having seen it run
			// so a quick exit (cancel/fail) before the first poll iteration still drops us to Idle.
			let seenRunning = skippedSpawn;
			while (this.state.type === StateType.Updating && !token.isCancellationRequested) {
				if (mutex.isActive(this.readyMutexName)) {
					this.setState(State.Ready(update, explicit, this._overwrite));
					return;
				}

				// Inno gone without `-ready` => install cancelled/failed; drop to Idle.
				if (this.isInstallerActive(mutex)) {
					seenRunning = true;
				} else if (seenRunning) {
					if (!this.availableUpdate?.updateProcess) {
						this.availableUpdate = undefined;
						this.setState(State.Idle(getUpdateType()));
					}
					return;
				}

				try {
					const progressContent = await readFile(progressFilePath, 'utf8');
					if (!token.isCancellationRequested) {
						const [currentStr, maxStr] = progressContent.split(',');
						const currentProgress = parseInt(currentStr, 10);
						const maxProgress = parseInt(maxStr, 10);
						if (!isNaN(currentProgress) && !isNaN(maxProgress) && this.state.type === StateType.Updating) {
							if (this.state.currentProgress !== currentProgress || this.state.maxProgress !== maxProgress) {
								this.setState(State.Updating(update, explicit, currentProgress, maxProgress));
							}
						}
					}
				} catch {
					// Progress file may not exist yet or be locked, ignore
				}

				await timeout(500);
			}
		};

		const cancelTimeout = new ProcessTimeRunOnceScheduler(() => {
			this.logService.warn('update#doApplyUpdate: polling timed out waiting for update to be ready');
			this.setState(State.Idle(getUpdateType(), 'Update did not complete within expected time'));
		}, 60 * 60 * 1000);

		// Poll for progress and ready mutex for 1 hour.
		cancelTimeout.schedule();
		poll().finally(() => {
			cancelTimeout.dispose();
			if (this.updateCancellationTokenSource === cts) {
				this.updateCancellationTokenSource = undefined;
			}
			cts.dispose();
		});
	}

	protected override async cancelUpdate(): Promise<void> {
		// Abort an in-flight check/download so it never reaches the background installer.
		const hadInFlightCheck = !!this.checkCancellationTokenSource;
		const hadPendingUpdate = !!this.availableUpdate;
		this.checkCancellationTokenSource?.dispose(true);
		this.checkCancellationTokenSource = undefined;

		// Only clean up if a check/download was in flight; avoids creating the cache dir when just disabled.
		if (hadInFlightCheck) {
			try {
				await this.checkPromise;
			} catch {
				// the chain swallows its own errors; ignore
			}
			await this.cleanupTempFiles();
		}

		// Tear down any pending (downloaded/applying) update.
		await this.cancelPendingUpdate();

		// Reclaim a partial versioned-resource folder a cancelled update may leave; only after real teardown.
		if (hadInFlightCheck || hadPendingUpdate) {
			this.collectGarbage().catch(err => this.logService.error('update#collectGarbage - failed to collect garbage', err));
		}
	}

	private async cleanupTempFiles(): Promise<void> {
		try {
			const cachePath = await this.cachePath;
			const files = await pfs.Promises.readdir(cachePath);
			await Promise.all(files.filter(file => file.endsWith('.tmp')).map(file => this.unlink(path.join(cachePath, file))));
		} catch (err) {
			this.logService.warn('update#cleanupTempFiles: failed to remove temporary download files', err);
		}
	}

	protected override async cancelPendingUpdate(): Promise<void> {
		if (!this.availableUpdate) {
			return;
		}

		const { updateProcess, updateFilePath, cancelFilePath } = this.availableUpdate;

		// Another instance owns the installer: abort if it's still running so we don't start a new
		// update cycle on top of it; keep `availableUpdate` so quit-and-install can still complete.
		if (!updateProcess && this.isInstallerActive(await this.mutex)) {
			throw new Error('Cannot cancel pending update: another instance is still running setup');
		}

		// Cancel the polling loop
		this.updateCancellationTokenSource?.dispose(true);
		this.updateCancellationTokenSource = undefined;

		if (updateProcess && updateProcess.exitCode === null) {
			this.logService.trace('update#cancelPendingUpdate: cancelling pending update');

			// Remove all listeners to prevent the exit handler from changing state
			updateProcess.removeAllListeners();
			const exitPromise = new Promise<boolean>(resolve => updateProcess.once('exit', () => resolve(true)));

			// Write the cancel file to signal Inno Setup to exit gracefully
			if (cancelFilePath) {
				try {
					await pfs.Promises.writeFile(cancelFilePath, 'cancel');
				} catch (err) {
					this.logService.warn('update#cancelPendingUpdate: failed to write cancel file', err);
				}
			}

			// Wait for the process to exit gracefully, then force-kill if needed
			const pid = updateProcess.pid;
			const exited = await Promise.race([exitPromise, timeout(30 * 1000).then(() => false)]);
			if (pid && !exited) {
				this.logService.trace('update#cancelPendingUpdate: process did not exit gracefully, killing process tree');
				await killTree(pid, true);
			}
		}

		// Clean up the flag file
		await this.unlink(updateFilePath);

		// Clean up the cancel file
		await this.unlink(cancelFilePath);

		// A staged update goes away with its folder; the zip stays in the cache, where the
		// next update's cleanup finds it.
		if (this.availableUpdate.stagingDir) {
			await forgetStagedUpdate(path.dirname(process.execPath)).catch(() => { });
			await removeStagedFolder(this.availableUpdate.stagingDir, originalFs.promises).catch(err => {
				this.logService.warn('update#cancelPendingUpdate: failed to remove the staged folder', err);
			});
		}

		this.availableUpdate = undefined;
	}

	/**
	 * PiCode: every window is gone by now, and the installer is about to replace the folder the memory
	 * engine runs from. One that outlived its window would keep those files open and the update would
	 * stop at "Access denied", so it is closed here, by where it runs from, before anything else.
	 */
	private stopMemoryEngine(): void {
		try {
			const stopped = stopEnginesInside(memoryFolderOf(this.environmentMainService.appRoot), systemMemoryEngines);
			if (stopped.length > 0) {
				this.logService.info(`update#quitAndInstall(): stopped the memory engine still running from this installation (${stopped.join(', ')})`);
			}
		} catch (error) {
			this.logService.warn('update#quitAndInstall(): could not check for a memory engine still running', error);
		}
	}

	/**
	 * Kept for upgrades from versions that shipped pi-intercom: its broker can still be running.
	 * PiCode: pi-intercom's broker runs detached on this binary with its working folder inside the
	 * profile, and outlives the editor. The installer must rename that profile folder to keep it across
	 * the swap, and Windows refuses while the broker sits in it, so the swap would be skipped.
	 */
	private stopIntercomBroker(): void {
		try {
			const exe = process.execPath;
			const stopped = stopIntercomBrokers(exe, dataFolderOf(this.environmentMainService.appRoot), systemBrokerProcesses(exe));
			if (stopped.length > 0) {
				this.logService.info(`update#quitAndInstall(): stopped the pi-intercom broker still running from this installation (${stopped.join(', ')})`);
			}
		} catch (error) {
			this.logService.warn('update#quitAndInstall(): could not check for a pi-intercom broker still running', error);
		}
	}

	protected override doQuitAndInstall(): void {
		if ((this.state.type !== StateType.Ready && this.state.type !== StateType.Restarting) || !this.availableUpdate) {
			return;
		}

		this.logService.trace('update#quitAndInstall(): running raw#quitAndInstall()');
		this.stopMemoryEngine();
		this.stopIntercomBroker();

		// The staged copy is swapped in by its script once this process quits, and the
		// new build starts itself. The swap script carries the relaunch; quitting is all
		// this side does.
		if (this.availableUpdate.stagingDir) {
			if (!this.startArchiveSwap({ stagingDir: this.availableUpdate.stagingDir, update: this.state.update })) {
				app.relaunch();
			}
			return;
		}

		if (this.availableUpdate.updateFilePath) {
			this.writeRelaunchArgumentsFile(this.cachePathSync, this.state.update.version);
			try {
				unlinkSync(this.availableUpdate.updateFilePath);
			} catch {
				// ignore
			}
		} else {
			const type = getUpdateType();
			if (type === UpdateType.WindowsInstaller) {
				this.logService.info(`update#doQuitAndInstall - msiexec.exe /i ${this.availableUpdate.packagePath}`);

				spawn('msiexec.exe', ['/i', this.availableUpdate.packagePath], {
					detached: true,
					stdio: ['ignore', 'ignore', 'ignore'],
					env: { ...process.env, __COMPAT_LAYER: 'RunAsInvoker' }
				});
			}
			else {
				const installerArgs = ['/silent', '/log', '/mergetasks=runcode,!desktopicon,!quicklaunchicon'];

				// Preserve session defining arguments (e.g. --extensions-dir) across the installer relaunch (see #322663).
				const relaunchArgsFilePath = this.writeRelaunchArgumentsFile(this.cachePathSync, this.state.update.version);
				if (relaunchArgsFilePath) {
					installerArgs.push(`/relaunchargs="${relaunchArgsFilePath}"`);
				}

				spawn(this.availableUpdate.packagePath, installerArgs, {
					detached: true,
					stdio: ['ignore', 'ignore', 'ignore'],
					windowsVerbatimArguments: true,
					env: { ...process.env, __COMPAT_LAYER: 'RunAsInvoker' }
				});
			}
		}
	}

	/** The script is written only now, so an update that is never applied leaves none beside the app. */
	private startArchiveSwap({ stagingDir, update }: IStagedUpdate): boolean {
		const appDir = path.dirname(process.execPath);
		const scriptPath = archiveSwapScriptPath(appDir, process.pid);
		this.logService.info(`update#startArchiveSwap - replacing this build with ${stagingDir}`);
		try {
			writeFileSync(scriptPath, archiveSwapScript(appDir, stagingDir, path.basename(process.execPath), process.pid, undefined, update.version, this.productService.commit));
			const swap = archiveSwapCommand(scriptPath);
			const started = spawnSync(swap.command, swap.args, swap.options);
			if (started.status !== 0) {
				throw started.error ?? new Error(`the swap could not be launched (${started.status})`);
			}
			return true;
		} catch (error) {
			this.logService.error('update#startArchiveSwap: the swap could not be started, this version stays', error);
			return false;
		}
	}

	private getRelaunchArgumentsFilePath(cachePath: string, version: string): string {
		return path.join(cachePath, `${RELAUNCH_ARGUMENTS_FILE_PREFIX}${version}`);
	}

	/**
	 * Writes the arguments from {@link getRelaunchArguments} to a file in the update cache and returns its path (or
	 * `undefined` when there is nothing to carry forward). The installer reads it and passes the arguments to `Code.exe`.
	 */
	private writeRelaunchArgumentsFile(cachePath: string, version: string): string | undefined {
		const relaunchArguments = getRelaunchArguments(this.environmentMainService.args, process.argv);
		const relaunchArgsFilePath = this.getRelaunchArgumentsFilePath(cachePath, version);

		if (!relaunchArguments) {
			try {
				unlinkSync(relaunchArgsFilePath); // remove any stale file from a previous relaunch
			} catch {
				// ignore
			}
			return undefined;
		}

		try {
			writeFileSync(relaunchArgsFilePath, relaunchArguments);
			return relaunchArgsFilePath;
		} catch (err) {
			this.logService.error('update#writeRelaunchArgumentsFile: failed to write relaunch arguments', err);
			return undefined;
		}
	}

	private async saveUpdateMetadata(update: IUpdate): Promise<void> {
		try {
			const cachePath = await this.cachePath;
			const metadataPath = path.join(cachePath, 'update-metadata.json');
			await pfs.Promises.writeFile(metadataPath, JSON.stringify(update));
		} catch (e) {
			this.logService.error('update#saveUpdateMetadata: failed to save', e);
		}
	}

	private async loadUpdateMetadata(): Promise<IUpdate | undefined> {
		try {
			const cachePath = await this.cachePath;
			const metadataPath = path.join(cachePath, 'update-metadata.json');
			if (await pfs.Promises.exists(metadataPath)) {
				const content = await readFile(metadataPath, 'utf8');
				return JSON.parse(content);
			}
		} catch (e) {
			this.logService.error('update#loadUpdateMetadata: failed to load', e);
		}
		return undefined;
	}

	protected override getUpdateType(): UpdateType {
		return getUpdateType();
	}

	override async _applySpecificUpdate(packagePath: string, commit?: string): Promise<void> {
		if (this.state.type !== StateType.Idle) {
			return;
		}

		const fastUpdatesEnabled = this.configurationService.getValue('update.enableWindowsBackgroundUpdates');
		const update: IUpdate = await this.loadUpdateMetadata() ?? { version: commit ?? 'unknown', productVersion: 'unknown' };

		this.setState(State.Downloading(update, true, false));
		this.availableUpdate = { packagePath };
		this.setState(State.Downloaded(update, true, false));

		if (fastUpdatesEnabled && this.productService.target === 'user') {
			this.doApplyUpdate();
		} else {
			this.setState(State.Ready(update, true, false));
		}
	}

	private isInstallerActive(mutex: typeof import('@vscode/windows-mutex')): boolean {
		return mutex.isActive(this.updatingMutexName) || mutex.isActive(this.setupMutexName);
	}

	private async unlink(path: string | undefined): Promise<void> {
		if (path) {
			try {
				await unlink(path);
			} catch (err) {
				const error = err as NodeJS.ErrnoException;
				if (error && error.code === 'ENOENT') {
					return;
				} else {
					this.logService.warn(`update#unlink: failed to unlink ${basename(path)}`, err);
				}
			}
		}
	}
}
