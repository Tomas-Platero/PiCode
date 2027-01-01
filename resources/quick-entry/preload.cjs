/*
 * The quick entry box's only bridge to the main process: four named calls and one event. The main
 * process checks that each call comes from this page.
 */

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quickEntry', {
	ready: () => ipcRenderer.invoke('picode-quick-entry:ready'),
	send: (text, project, open) => ipcRenderer.invoke('picode-quick-entry:send', text, project, open),
	close: () => ipcRenderer.invoke('picode-quick-entry:close'),
	resize: height => ipcRenderer.invoke('picode-quick-entry:resize', height),
	onShow: listener => { ipcRenderer.on('picode-quick-entry:show', (_event, state) => listener(state)); },
});
