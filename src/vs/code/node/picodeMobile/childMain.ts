/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { runBridgeChild } from './child.js';

/**
 * Entry point of the bridge process. The editor starts it with its own executable running as Node
 * (`ELECTRON_RUN_AS_NODE`) and an IPC channel; everything it needs arrives in the first message.
 */
const send = process.send?.bind(process);
if (send === undefined) {
	console.error('The phone bridge must be started by PiCode.');
	process.exit(2);
}

runBridgeChild({
	send: message => send(message),
	onMessage: listener => process.on('message', listener),
	onDisconnect: listener => process.on('disconnect', listener),
}, () => process.exit(0));
