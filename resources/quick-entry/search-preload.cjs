/*
 * The search box's only bridge to the main process: five named calls and two events. The main
 * process checks that each call comes from this page.
 */

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('picodeSearch', {
	ready: () => ipcRenderer.invoke('picode-search:ready'),
	search: (query, filter) => ipcRenderer.invoke('picode-search:search', query, filter),
	open: (revision, index) => ipcRenderer.invoke('picode-search:open', revision, index),
	close: () => ipcRenderer.invoke('picode-search:close'),
	resize: height => ipcRenderer.invoke('picode-search:resize', height),
	onShow: listener => { ipcRenderer.on('picode-search:show', (_event, state) => listener(state)); },
	onResults: listener => { ipcRenderer.on('picode-search:results', (_event, results) => listener(results)); },
});
