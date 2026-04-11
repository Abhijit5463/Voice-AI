const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    executeAction: (command) => ipcRenderer.invoke('execute-action', { command }),
    transcribeAudio: (buffer) => ipcRenderer.invoke('transcribe-audio', buffer),
    trainPersona: (contactName, fileContent) => ipcRenderer.invoke('train-persona', contactName, fileContent),
    getApiKey: () => ipcRenderer.invoke('get-api-key'),
    saveApiKey: (key) => ipcRenderer.invoke('save-api-key', key),
    onAgentUpdate: (callback) => ipcRenderer.on('agent-update', (event, msg) => callback(msg)),
    removeAllListeners: (channel) => ipcRenderer.removeAllListeners(channel)
});
