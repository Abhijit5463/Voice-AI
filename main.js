const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const agent = require('./agent');
const persona = require('./persona');
const { runAgentLoop, transcribeAudio } = agent;
const { trainPersona } = persona;

const GURU_DIR = path.join(os.homedir(), '.guru');
const CONFIG_FILE = path.join(GURU_DIR, 'config.json');

// Initialize API key on boot
try {
    if (!fs.existsSync(GURU_DIR)) fs.mkdirSync(GURU_DIR, { recursive: true });
    if (fs.existsSync(CONFIG_FILE)) {
        const config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
        if (config.apiKey) {
            agent.setApiKey(config.apiKey);
            persona.setApiKey(config.apiKey);
        }
    }
} catch (e) {
    console.error("Error loading config:", e);
}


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

  ipcMain.handle('get-api-key', () => {
      try {
          if (fs.existsSync(CONFIG_FILE)) {
              const config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
              return config.apiKey || '';
          }
      } catch (e) {
          console.error("Error reading config", e);
      }
      return '';
  });

  ipcMain.handle('save-api-key', (event, key) => {
      try {
          let config = {};
          if (fs.existsSync(CONFIG_FILE)) {
              config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
          }
          config.apiKey = key;
          fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
          // Apply changes immediately
          agent.setApiKey(key);
          persona.setApiKey(key);
          return { status: "success" };
      } catch (e) {
          console.error("Error saving API key", e);
          return { status: "error", message: e.message };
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
