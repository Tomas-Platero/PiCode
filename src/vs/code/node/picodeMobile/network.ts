/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { NetworkInterfaceInfo } from 'node:os';

/** What a person is told about an address they could let the phone connect to. */
export type AddressKind = 'this-computer' | 'local-network' | 'tailscale';

export interface OfferedAddress {
	readonly address: string;
	readonly kind: AddressKind;
	/** Shown in the picker. */
	readonly label: string;
	/** Anyone on that network can reach the port. They still need a one-time code and a paired phone. */
	readonly exposed: boolean;
	/** The interface it belongs to (for display only). */
	readonly interfaceName: string;
}

const LABELS: Record<AddressKind, string> = {
	'this-computer': 'This computer only',
	'local-network': 'Local network',
	'tailscale': 'Tailscale',
};

function octets(address: string): number[] | undefined {
	const parts = address.split('.');
	if (parts.length !== 4) {
		return undefined;
	}
	const numbers = parts.map(p => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
	return numbers.every(n => n >= 0 && n <= 255) ? numbers : undefined;
}

/**
 * What kind of address this is, or `undefined` when it must never be offered: public addresses,
 * link-local ones, wildcards and anything that is not a plain IPv4 address. IPv6 is left out on
 * purpose in this first version: the pairing link and the phone app only handle IPv4 hosts.
 */
export function classifyAddress(address: string, interfaceName = ''): AddressKind | undefined {
	const o = octets(address);
	if (o === undefined) {
		return undefined;
	}
	const [a, b] = o;
	if (a === 127) {
		return 'this-computer';
	}
	// Tailscale hands out addresses from the carrier-grade NAT range 100.64.0.0/10.
	if (a === 100 && b >= 64 && b <= 127) {
		return 'tailscale';
	}
	if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) {
		// A Tailscale interface may also carry a private address; trust the name when it says so.
		return /^tailscale/i.test(interfaceName) ? 'tailscale' : 'local-network';
	}
	return undefined;
}

/** The addresses of this computer that may be offered, safest first. Never wildcards, never public addresses. */
export function offeredAddresses(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>): OfferedAddress[] {
	const seen = new Set<string>();
	const result: OfferedAddress[] = [];
	for (const [name, infos] of Object.entries(interfaces)) {
		for (const info of infos ?? []) {
			if (info.family !== 'IPv4' || (info.internal && info.address !== '127.0.0.1')) {
				continue;
			}
			const kind = classifyAddress(info.address, name);
			if (kind === undefined || seen.has(info.address)) {
				continue;
			}
			seen.add(info.address);
			result.push({ address: info.address, kind, label: LABELS[kind], exposed: kind !== 'this-computer', interfaceName: name });
		}
	}
	const order: Record<AddressKind, number> = { 'this-computer': 0, 'tailscale': 1, 'local-network': 2 };
	return result.sort((x, y) => order[x.kind] - order[y.kind] || x.address.localeCompare(y.address));
}

/** Why a configured address cannot be used now, or `undefined`. A gone address is never swapped for another one silently. */
export function addressProblem(host: string, offered: readonly OfferedAddress[]): string | undefined {
	if (octets(host) === undefined || classifyAddress(host) === undefined) {
		return 'Choose one address of this computer: this computer only, your local network or Tailscale.';
	}
	if (!offered.some(o => o.address === host)) {
		return 'The address you chose is not available any more. Choose another one.';
	}
	return undefined;
}

/** Virtual adapters (WSL, Hyper-V, Docker, VM bridges) often carry a private address the phone cannot reach. */
const VIRTUAL_INTERFACE = /^(vethernet|wsl|docker|br-|veth|vmware|virtualbox|hyper-v|hamachi|zerotier|loopback)/i;

function autoRank(entry: OfferedAddress): number {
	const [first, second] = entry.address.split('.').map(Number);
	const virtual = VIRTUAL_INTERFACE.test(entry.interfaceName) ? 10 : 0;
	if (entry.kind === 'local-network') {
		return (first === 192 && second === 168 ? 0 : first === 10 ? 1 : 2) + virtual;
	}
	return (entry.kind === 'tailscale' ? 3 : 4) + virtual;
}

/**
 * The address the phone should use when nobody picks one: a real local network address first
 * (192.168.x.x, then 10.x.x.x, then the rest, virtual adapters last), then Tailscale, then this
 * computer alone. An explicitly chosen address is kept while it exists; when it disappears
 * (another network, a VPN that is off) the best one available now is used instead.
 */
export function chooseAddress(configured: string, offered: readonly OfferedAddress[]): string | undefined {
	const wanted = configured.trim();
	if (wanted.length > 0 && offered.some(entry => entry.address === wanted)) {
		return wanted;
	}
	return [...offered].sort((left, right) => autoRank(left) - autoRank(right) || left.address.localeCompare(right.address))[0]?.address;
}
