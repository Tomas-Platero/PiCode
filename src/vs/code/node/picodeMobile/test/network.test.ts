/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { NetworkInterfaceInfo } from 'node:os';
import { addressProblem, chooseAddress, classifyAddress, offeredAddresses } from '../network.js';

const v4 = (address: string, internal = false): NetworkInterfaceInfo => ({ address, family: 'IPv4', internal, netmask: '255.255.255.0', mac: '00:00:00:00:00:00', cidr: `${address}/24` });

test('addresses are told apart by who can reach them', () => {
	assert.equal(classifyAddress('127.0.0.1'), 'this-computer');
	assert.equal(classifyAddress('100.101.102.103'), 'tailscale');
	assert.equal(classifyAddress('192.168.1.20'), 'local-network');
	assert.equal(classifyAddress('10.0.0.5'), 'local-network');
	assert.equal(classifyAddress('172.16.0.1'), 'local-network');
	assert.equal(classifyAddress('10.1.1.1', 'Tailscale'), 'tailscale');
});

test('public, link-local, wildcard and malformed addresses are never offered', () => {
	for (const bad of ['8.8.8.8', '172.32.0.1', '100.63.0.1', '100.128.0.1', '169.254.1.1', '0.0.0.0', '::', '::1', 'fe80::1', '192.168.1', '192.168.1.256', 'localhost', '']) {
		assert.equal(classifyAddress(bad), undefined, bad);
	}
});

test('the list has no duplicates, no public addresses, and the safest first', () => {
	const list = offeredAddresses({
		Wifi: [v4('192.168.1.20'), v4('8.8.4.4')],
		Tailscale: [v4('100.90.1.2')],
		Loopback: [v4('127.0.0.1', true)],
		Docker: [v4('192.168.1.20'), { address: 'fe80::1', family: 'IPv6', internal: false, netmask: 'ffff:ffff:ffff:ffff::', mac: '00:00:00:00:00:00', cidr: 'fe80::1/64', scopeid: 0 }],
		Other: [v4('127.0.0.2', true)],
	});
	assert.deepEqual(list.map(a => a.address), ['127.0.0.1', '100.90.1.2', '192.168.1.20']);
	assert.deepEqual(list.map(a => a.exposed), [false, true, true]);
	assert.equal(list[0].label, 'This computer only');
});

test('an address that is gone is a problem, and is never replaced by another one', () => {
	const offered = offeredAddresses({ Wifi: [v4('192.168.1.20')], Loopback: [v4('127.0.0.1', true)] });
	assert.equal(addressProblem('192.168.1.20', offered), undefined);
	assert.equal(addressProblem('127.0.0.1', offered), undefined);
	assert.match(addressProblem('192.168.1.99', offered) ?? '', /not available any more/);
	for (const host of ['0.0.0.0', '::', '8.8.8.8', 'my-pc.local']) {
		assert.notEqual(addressProblem(host, offered), undefined, host);
	}
});

test('the best address is picked automatically, and a chosen one is kept while it exists', () => {
	const offered = offeredAddresses({
		Tailscale: [v4('100.90.1.2')],
		WSL: [v4('172.20.0.1')],
		Wifi: [v4('192.168.1.20')],
		Loopback: [v4('127.0.0.1', true)],
	});
	assert.equal(chooseAddress('', offered), '192.168.1.20');
	assert.equal(chooseAddress('100.90.1.2', offered), '100.90.1.2');
	assert.equal(chooseAddress('192.168.1.99', offered), '192.168.1.20', 'a gone choice falls back to the best one available now');
	const noWifi = offeredAddresses({ Tailscale: [v4('100.90.1.2')], Loopback: [v4('127.0.0.1', true)] });
	assert.equal(chooseAddress('', noWifi), '100.90.1.2');
	const onlyLoopback = offeredAddresses({ Loopback: [v4('127.0.0.1', true)] });
	assert.equal(chooseAddress('', onlyLoopback), '127.0.0.1');
	assert.equal(chooseAddress('', []), undefined);
});
