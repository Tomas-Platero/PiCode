/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * Small pure helpers for the phone pairing window: what to show for the time left, the
 * certificate fingerprint and the address in the link.
 */

/** `1:52`, never negative. */
export function formatCountdown(msLeft: number): string {
	const total = Math.max(0, Math.ceil(msLeft / 1000));
	return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** The first 16 hex digits in groups of four (`3F2A 9C41 07DE B812`), enough to compare by eye. */
export function shortFingerprint(fingerprint: string): string {
	return (fingerprint.match(/[0-9a-f]/gi) ?? []).join('').slice(0, 16).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}

/** The whole fingerprint in groups of four, for the expanded view. */
export function groupedFingerprint(fingerprint: string): string {
	return (fingerprint.match(/[0-9a-f]/gi) ?? []).join('').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}

/** The host a pairing link points at, or `undefined` if it is not one. */
export function hostOfPairingLink(link: string): string | undefined {
	const match = /^picode:\/\/pair\?(.*)$/.exec(link);
	return match ? new URLSearchParams(match[1]).get('host') ?? undefined : undefined;
}

/** A link to this computer itself: a phone cannot use it. */
export function isLoopbackHost(host: string | undefined): boolean {
	return host !== undefined && (host === 'localhost' || /^127\./.test(host) || host === '::1');
}
