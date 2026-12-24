/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Schemas, matchesScheme } from '../../../../base/common/network.js';
import { URI } from '../../../../base/common/uri.js';
import { localize } from '../../../../nls.js';
import { IClipboardService } from '../../../../platform/clipboard/common/clipboardService.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IOpenerService, OpenOptions } from '../../../../platform/opener/common/opener.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { IWorkspaceTrustManagementService, IWorkspaceTrustRequestService } from '../../../../platform/workspace/common/workspaceTrust.js';
import { IWorkbenchContribution } from '../../../common/contributions.js';
import { ITrustedDomainService } from './trustedDomainService.js';
import { readStaticTrustedDomains, TRUSTED_DOMAINS_CONTENT_STORAGE_KEY, TRUSTED_DOMAINS_STORAGE_KEY } from './trustedDomains.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { showPicodeOpenLink } from '../../picode/browser/picodeOpenLink.js';

export class OpenerValidatorContributions implements IWorkbenchContribution {

	constructor(
		@IOpenerService private readonly _openerService: IOpenerService,
		@IStorageService private readonly _storageService: IStorageService,
		@IClipboardService private readonly _clipboardService: IClipboardService,
		@IInstantiationService private readonly _instantiationService: IInstantiationService,
		@IConfigurationService private readonly _configurationService: IConfigurationService,
		@IWorkspaceTrustManagementService private readonly _workspaceTrustService: IWorkspaceTrustManagementService,
		@IWorkspaceTrustRequestService private readonly _workspaceTrustRequestService: IWorkspaceTrustRequestService,
		@ITrustedDomainService private readonly _trustedDomainService: ITrustedDomainService,
		@IWorkbenchLayoutService private readonly _layoutService: IWorkbenchLayoutService,
	) {
		this._openerService.registerValidator({ shouldOpen: (uri, options) => this.validateLink(uri, options) });
	}

	async validateLink(resource: URI | string, openOptions?: OpenOptions): Promise<boolean> {
		const resourceUri = typeof resource === 'string' ? URI.parse(resource) : resource;

		if (matchesScheme(resourceUri, Schemas.command)
			&& !this._workspaceTrustService.isWorkspaceTrusted()
			&& (openOptions?.allowCommands === true || (Array.isArray(openOptions?.allowCommands) && openOptions.allowCommands.includes(resourceUri.path)))) {
			let message: string | undefined;
			if (openOptions?.fromWorkspace) {
				message = localize('commandWorkspaceTrust', "Running a command from a link requires trusting this workspace.");
			}

			if (message) {
				return await this._workspaceTrustRequestService.requestWorkspaceTrust({ message }) === true;
			}
		}

		if (!matchesScheme(resourceUri, Schemas.http) && !matchesScheme(resourceUri, Schemas.https)) {
			return true;
		}

		if (openOptions?.fromWorkspace && this._workspaceTrustService.isWorkspaceTrusted() && !this._configurationService.getValue('workbench.trustedDomains.promptInTrustedWorkspace')) {
			return true;
		}

		const originalResource = resource;

		if (this._trustedDomainService.isValid(resourceUri)) {
			return true;
		} else {
			const { scheme, authority, path, query, fragment } = resourceUri;
			let formattedLink = `${scheme}://${authority}${path}`;

			const linkTail = `${query ? '?' + query : ''}${fragment ? '#' + fragment : ''}`;


			const remainingLength = Math.max(0, 60 - formattedLink.length);
			const linkTailLengthToKeep = Math.min(Math.max(5, remainingLength), linkTail.length);

			if (linkTailLengthToKeep === linkTail.length) {
				formattedLink += linkTail;
			} else {
				// keep the first char ? or #
				// add ... and keep the tail end as much as possible
				formattedLink += linkTail.charAt(0) + '...' + linkTail.substring(linkTail.length - linkTailLengthToKeep + 1);
			}

			// PiCode: its own window instead of the system dialog.
			const fullLink = typeof originalResource === 'string' ? originalResource : resourceUri.toString(true);
			const { answer, trustSite } = await showPicodeOpenLink({
				container: this._layoutService.activeContainer,
				host: authority,
				link: typeof originalResource === 'string' ? originalResource : formattedLink,
			});
			if (answer === 'copy') {
				await this._clipboardService.writeText(fullLink);
				return false;
			}
			if (answer !== 'open') {
				return false;
			}
			if (trustSite) {
				const { trustedDomains } = this._instantiationService.invokeFunction(readStaticTrustedDomains);
				const site = `${scheme}://${authority}`;
				if (!trustedDomains.includes(site)) {
					this._storageService.remove(TRUSTED_DOMAINS_CONTENT_STORAGE_KEY, StorageScope.APPLICATION);
					this._storageService.store(TRUSTED_DOMAINS_STORAGE_KEY, JSON.stringify([...trustedDomains, site]), StorageScope.APPLICATION, StorageTarget.USER);
				}
			}
			return true;
		}
	}
}
