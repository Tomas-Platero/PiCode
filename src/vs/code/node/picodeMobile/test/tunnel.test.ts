/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTunnelPairingUri } from '../pairingUri.js';
import { startAwayTunnel, tunnelHostOf, tunnelStatusOf, type ConnectTunnel, type TunnelStatus } from '../tunnel.js';

test('a public address is only taken from a plain https URL', () => {
	assert.equal(tunnelHostOf('https://qbfk5ro4l7zy.opentunnel.xyz'), 'qbfk5ro4l7zy.opentunnel.xyz');
	assert.equal(tunnelHostOf('https://qbfk5ro4l7zy.opentunnel.xyz/'), 'qbfk5ro4l7zy.opentunnel.xyz');
	assert.equal(tunnelHostOf('http://qbfk5ro4l7zy.opentunnel.xyz'), undefined);
	assert.equal(tunnelHostOf('not a url'), undefined);
	assert.equal(tunnelHostOf(''), undefined);
	assert.equal(tunnelHostOf(undefined), undefined);
});

test('tunnel events say when it is ready, retrying or stopped', () => {
	const host = 'abc.opentunnel.xyz';
	assert.deepEqual(tunnelStatusOf({ type: 'connecting', attempt: 0 }, host), { state: 'starting' });
	assert.deepEqual(tunnelStatusOf({ type: 'connected', session: 's', routes: ['@'] }, host), { state: 'ready', host });
	assert.deepEqual(tunnelStatusOf({ type: 'reconnecting', attempt: 2, delayMs: 1000 }, host), { state: 'starting' });
	assert.deepEqual(tunnelStatusOf({ type: 'disconnected', reason: 'socket closed' }, host), { state: 'offline', reason: 'socket closed' });
	assert.deepEqual(tunnelStatusOf({ type: 'route-conflict', routes: ['@'] }, host), { state: 'offline', reason: 'The address is already in use by another program.' });
	assert.equal(tunnelStatusOf({ type: 'connection-opened', conn: 1, route: '@', peer: '1.2.3.4:5' }, host), undefined);
	assert.equal(tunnelStatusOf({ type: 'certificate-renewed', expiry: '2026-12-31T00:00:00Z' }, host), undefined);
});

test('starting reports progress, keeps the public hostname and closes when stopped', async () => {
	const statuses: TunnelStatus[] = [];
	let closed = 0;
	let seenTarget: string | undefined;
	let seenDataHome: string | undefined;
	const connect: ConnectTunnel = async options => {
		seenTarget = options.target;
		seenDataHome = options.dataHome;
		options.onEvent({ type: 'connecting', attempt: 0 });
		return { host: 'abc.opentunnel.xyz', close: async () => { closed++; } };
	};
	const tunnel = startAwayTunnel({ stateDir: 'C:\\state', port: 4321, onStatus: status => statuses.push(status), connect });
	for (let i = 0; i < 100 && tunnel.host === undefined; i++) {
		await new Promise(resolve => setTimeout(resolve, 10));
	}
	assert.equal(tunnel.host, 'abc.opentunnel.xyz');
	assert.deepEqual(statuses[0], { state: 'starting' });
	assert.deepEqual(statuses.at(-1), { state: 'ready', host: 'abc.opentunnel.xyz' });
	assert.equal(seenTarget, '127.0.0.1:4321');
	assert.equal(seenDataHome, 'C:\\state');
	await tunnel.close();
	assert.equal(closed, 1);
	await tunnel.close();
	assert.equal(closed, 1, 'closing twice is harmless');
});

test('a tunnel that cannot start is reported as failed and can still be closed', async () => {
	const statuses: TunnelStatus[] = [];
	const tunnel = startAwayTunnel({
		stateDir: 'C:\\state',
		port: 1,
		onStatus: status => statuses.push(status),
		connect: async () => { throw new Error('no internet'); },
	});
	for (let i = 0; i < 100 && !statuses.some(status => status.state === 'failed'); i++) {
		await new Promise(resolve => setTimeout(resolve, 10));
	}
	assert.equal(tunnel.host, undefined);
	assert.deepEqual(statuses.at(-1), { state: 'failed', reason: 'no internet' });
	await tunnel.close();
});

test('the tunnel pairing link carries the public hostname and the one-time code', () => {
	const uri = buildTunnelPairingUri({ host: 'abc.opentunnel.xyz', code: 'ABCDEFGHJK' });
	assert.equal(uri, 'picode://pair?tunnel=abc.opentunnel.xyz&code=ABCDEFGHJK');
});
