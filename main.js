const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { runAgentLoop, transcribeAudio } = require('./agent');
const { trainPersona } = require('./persona');

function createWindow() {
  const win = new BrowserWindow({
    width: 450,
    height: 700,
    backgroundColor: '#0f172a',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0f172a',
      symbolColor: '#f1f5f9'
    }
  });

  win.loadURL('http://localhost:5174').catch(() => {
    win.loadFile('dist/index.html');
  });

  // --- IPC Listeners for the Agent Loop ---
  ipcMain.handle('execute-action', async (event, action) => {
    console.log("Main Process received action:", action);
    try {
        const result = await runAgentLoop(action.command, (msg) => {
            // Send stream updates to frontend
            win.webContents.send('agent-update', msg);
        });
        return { status: "success", feedback: result };
    } catch (e) {
        console.error("Agent error:", e);
        return { status: "error", feedback: e.message };
    }
  });

  ipcMain.handle('transcribe-audio', async (event, buffer) => {
    console.log("Main Process received audio chunk for transcription.");
    try {
        const text = await transcribeAudio(buffer);
        return { status: "success", text };
    } catch (e) {
        console.error("Transcription error:", e);
        return { status: "error", error: e.message };
    }
  });

  ipcMain.handle('train-persona', async (event, contactName, fileContent) => {
    console.log(`Main Process received file to train persona for: ${contactName}`);
    try {
        const result = await trainPersona(contactName, fileContent);
        return { status: "success", message: result };
    } catch (e) {
        console.error("Persona training error:", e);
        return { status: "error", error: e.message };
    }
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
