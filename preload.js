const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    executeAction: (command) => ipcRenderer.invoke('execute-action', { command }),
    transcribeAudio: (buffer) => ipcRenderer.invoke('transcribe-audio', buffer),
    onAgentUpdate: (callback) => ipcRenderer.on('agent-update', (event, msg) => callback(msg)),
    removeAllListeners: (channel) => ipcRenderer.removeAllListeners(channel)
});
