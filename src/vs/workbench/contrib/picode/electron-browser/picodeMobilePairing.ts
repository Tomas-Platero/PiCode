/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import '../browser/media/picodeMobilePairing.css';
import { $, addDisposableListener, append, EventType } from '../../../../base/browser/dom.js';
import { StandardKeyboardEvent } from '../../../../base/browser/keyboardEvent.js';
import { Codicon } from '../../../../base/common/codicons.js';
import { onUnexpectedError } from '../../../../base/common/errors.js';
import { KeyCode } from '../../../../base/common/keyCodes.js';
import { DisposableStore, toDisposable } from '../../../../base/common/lifecycle.js';
import { ThemeIcon } from '../../../../base/common/themables.js';
import { ipcRenderer } from '../../../../base/parts/sandbox/electron-browser/globals.js';
import { localize, localize2 } from '../../../../nls.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { IClipboardService } from '../../../../platform/clipboard/common/clipboardService.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IWorkbenchLayoutService } from '../../../services/layout/browser/layoutService.js';
import { buildPicodeMascot } from '../browser/picodeMascot.js';
import { formatCountdown, groupedFingerprint, hostOfPairingLink, isLoopbackHost, shortFingerprint } from '../common/picodeMobilePairingFormat.js';
import { encodeQr, qrToSvg } from '../common/picodeQr.js';

/**
 * The window for pairing a phone: a QR code and a link that expire in two minutes, the code to type
 * by hand, the certificate fingerprint to compare, and a line that says when the phone has paired.
 *
 * The main process answers on `vscode:picodeMobile*` channels (`code/electron-main/picodeMobile/`).
 * The code and link come back only to this window and are never written anywhere: closing the
 * window drops them, and the bridge forgets the code when it expires or is used.
 */
export const PICODE_MOBILE_PAIR_COMMAND_ID = 'picode.mobile.pair';

interface BridgeState { readonly kind: 'off' | 'starting' | 'running' | 'error'; readonly reason?: string }
interface PairResult { readonly kind: 'pair'; readonly uri: string; readonly code: string; readonly expiresAt: number; readonly fingerprint: string }
interface Device { readonly id: string; readonly name: string }
interface DevicesResult { readonly devices: readonly Device[] }

const SVG_NS = 'http://www.w3.org/2000/svg';
let openWindow: { close(): void } | undefined;

function showPairing(accessor: ServicesAccessor): void {
	openWindow?.close();
	const layoutService = accessor.get(IWorkbenchLayoutService);
	const clipboardService = accessor.get(IClipboardService);
	const commandService = accessor.get(ICommandService);

	const disposables = new DisposableStore();
	const backdrop = append(layoutService.activeContainer, $('.picode-mobile-backdrop'));
	disposables.add(toDisposable(() => backdrop.remove()));
	const card = append(backdrop, $('.picode-mobile-pair', { role: 'dialog', 'aria-label': localize('picode.mobile.pair.title', "Pair your phone") }));
	const header = append(card, $('.picode-mobile-header'));
	const mascot = append(header, buildPicodeMascot('phone'));
	append(header, $('h2.picode-mobile-title')).textContent = localize('picode.mobile.pair.title', "Pair your phone");
	const closeButton = append(header, $(`button.picode-mobile-close${ThemeIcon.asCSSSelector(Codicon.close)}`, { type: 'button', title: localize('picode.mobile.pair.close', "Close") }));
	const content = append(card, $('.picode-mobile-content'));

	const close = () => {
		openWindow = undefined;
		disposables.dispose();
	};
	openWindow = { close };
	disposables.add(addDisposableListener(closeButton, EventType.CLICK, close));
	disposables.add(addDisposableListener(backdrop, EventType.MOUSE_DOWN, e => { if (e.target === backdrop) { close(); } }));
	disposables.add(addDisposableListener(card, EventType.KEY_DOWN, e => {
		if (new StandardKeyboardEvent(e).equals(KeyCode.Escape)) {
			e.preventDefault();
			e.stopPropagation();
			close();
		}
	}));

	const message = (text: string, withSettings: boolean) => {
		content.replaceChildren();
		append(content, $('p.picode-mobile-note')).textContent = text;
		if (withSettings) {
			const button = append(content, $('button.picode-mobile-button', { type: 'button' }));
			button.textContent = localize('picode.mobile.pair.settings', "Open Settings");
			disposables.add(addDisposableListener(button, EventType.CLICK, () => {
				close();
				commandService.executeCommand('workbench.action.openSettings', 'picode.mobile').catch(onUnexpectedError);
			}));
		}
	};

	/** Everything that lives only while one code is on screen. */
	const codeLife = disposables.add(new DisposableStore());

	const showCode = async () => {
		codeLife.clear();
		mascot.classList.remove('paired');
		mascot.classList.add('waiting');
		content.replaceChildren();
		const known = new Set(((await ipcRenderer.invoke('vscode:picodeMobileGetDevices')) as DevicesResult).devices.map(d => d.id));
		const pair = (await ipcRenderer.invoke('vscode:picodeMobilePair')) as PairResult;
		if (disposables.isDisposed) {
			return;
		}

		const layout = append(content, $('.picode-mobile-layout'));
		const qrBox = append(layout, $('.picode-mobile-qr', { role: 'img', 'aria-label': localize('picode.mobile.pair.qr', "QR code to scan with your phone") }));
		const qr = qrToSvg(encodeQr(pair.uri));
		const svg = append(qrBox, document.createElementNS(SVG_NS, 'svg') as SVGSVGElement);
		svg.setAttribute('viewBox', `0 0 ${qr.size} ${qr.size}`);
		svg.setAttribute('shape-rendering', 'crispEdges');
		const path = document.createElementNS(SVG_NS, 'path');
		path.setAttribute('d', qr.path);
		svg.appendChild(path);

		const side = append(layout, $('.picode-mobile-side'));
		append(side, $('p.picode-mobile-lead')).textContent = localize('picode.mobile.pair.lead', "Open PiCode Mobile on your phone and scan this code.");
		const linkRow = append(side, $('.picode-mobile-link'));
		const link = append(linkRow, $('input.picode-mobile-link-input', { type: 'text', readonly: 'true', 'aria-label': localize('picode.mobile.pair.link', "Pairing link") })) as HTMLInputElement;
		link.value = pair.uri;
		const copy = append(linkRow, $('button.picode-mobile-button', { type: 'button' }));
		copy.textContent = localize('picode.mobile.pair.copy', "Copy link");
		codeLife.add(addDisposableListener(copy, EventType.CLICK, async () => {
			await clipboardService.writeText(pair.uri);
			copy.textContent = localize('picode.mobile.pair.copied', "Link copied");
		}));
		const typed = append(side, $('.picode-mobile-code'));
		append(typed, $('span.picode-mobile-code-label')).textContent = localize('picode.mobile.pair.code', "Code to type");
		append(typed, $('span.picode-mobile-code-value')).textContent = `${pair.code.slice(0, 5)} ${pair.code.slice(5)}`;
		const expires = append(side, $('.picode-mobile-expires'));
		const status = append(side, $('.picode-mobile-status'));
		status.textContent = localize('picode.mobile.pair.waiting', "Waiting for your phone…");
		if (isLoopbackHost(hostOfPairingLink(pair.uri))) {
			append(side, $('p.picode-mobile-warning')).textContent = localize('picode.mobile.pair.loopback', "This address only works on this computer. Choose your local network or Tailscale address in Settings so your phone can reach it.");
		}
		const details = append(side, $('details.picode-mobile-fingerprint'));
		append(details, $('summary')).textContent = localize('picode.mobile.pair.fingerprint', "Certificate fingerprint {0}…", shortFingerprint(pair.fingerprint));
		append(details, $('p')).textContent = groupedFingerprint(pair.fingerprint);

		// The code is good for two minutes: after that the picture and the link go, not just dim.
		const tick = () => {
			const left = pair.expiresAt - Date.now();
			if (left > 0) {
				expires.textContent = localize('picode.mobile.pair.expires', "Expires in {0}", formatCountdown(left));
				return;
			}
			codeLife.clear();
			mascot.classList.remove('waiting');
			content.replaceChildren();
			append(content, $('p.picode-mobile-note')).textContent = localize('picode.mobile.pair.expired', "This code has expired.");
			const again = append(content, $('button.picode-mobile-button', { type: 'button' }));
			again.textContent = localize('picode.mobile.pair.again', "Get a new code");
			disposables.add(addDisposableListener(again, EventType.CLICK, () => { showCode().catch(onUnexpectedError); }));
		};
		tick();
		const timer = setInterval(tick, 1000);
		codeLife.add(toDisposable(() => clearInterval(timer)));

		// A phone that signs in with this code shows up as a device we did not know a moment ago.
		const onDevices = () => {
			ipcRenderer.invoke('vscode:picodeMobileGetDevices').then(reply => {
				const added = (reply as DevicesResult).devices.find(d => !known.has(d.id));
				if (added && !disposables.isDisposed) {
					codeLife.clear();
					mascot.classList.remove('waiting');
					mascot.classList.add('paired');
					content.replaceChildren();
					append(content, $('p.picode-mobile-note.success')).textContent = localize('picode.mobile.pair.paired', "{0} is paired. You can close this window.", added.name);
					const done = append(content, $('button.picode-mobile-button', { type: 'button' }));
					done.textContent = localize('picode.mobile.pair.done', "Done");
					disposables.add(addDisposableListener(done, EventType.CLICK, close));
				}
			}, onUnexpectedError);
		};
		ipcRenderer.on('vscode:picodeMobileDevicesChanged', onDevices);
		codeLife.add(toDisposable(() => ipcRenderer.removeListener('vscode:picodeMobileDevicesChanged', onDevices)));
	};

	(async () => {
		const state = (await ipcRenderer.invoke('vscode:picodeMobileGetState')) as BridgeState;
		if (disposables.isDisposed) {
			return;
		}
		if (state.kind === 'running') {
			await showCode();
		} else if (state.kind === 'starting') {
			message(localize('picode.mobile.pair.starting', "PiCode Mobile is starting. Try again in a moment."), false);
		} else if (state.kind === 'error') {
			message(state.reason ?? localize('picode.mobile.pair.error', "PiCode Mobile could not start."), true);
		} else {
			message(localize('picode.mobile.pair.off', "PiCode Mobile is off. Turn it on in Settings to pair a phone."), true);
		}
	})().catch(error => {
		onUnexpectedError(error);
		message(localize('picode.mobile.pair.failed', "Could not get a pairing code. Try again."), false);
	});
}

registerAction2(class PicodeMobilePairAction extends Action2 {
	constructor() {
		super({
			id: PICODE_MOBILE_PAIR_COMMAND_ID,
			title: localize2('picode.mobile.pair.command', "Pair a Phone…"),
			category: localize2('picode.category', "PiCode"),
			icon: Codicon.deviceMobile,
			f1: true,
		});
	}

	run(accessor: ServicesAccessor): void {
		showPairing(accessor);
	}
});
