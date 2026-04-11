# 🧠 Guru - Desktop Assistant

Guru is a desktop voice assistant built with Node.js, Electron, and Playwright. It uses the `llama-3.3-70b-versatile` model (via Groq) to parse natural language commands and execute browser automation or system actions. 

This project aims to demonstrate LLM-driven GUI interaction. It has **explicit limitations** and operates with raw access to the DOM and limited system shell access.

> [!WARNING]
> **Safety & Governance**
> This assistant has the capability to control WhatsApp Web and send messages on your behalf.
> - **WhatsApp Automation Boundaries:** It currently runs an autonomous read-interpret-reply loop when given the "chat with [Name] on whatsapp" command. The agent will read incoming messages and automatically type and send replies mimicking the trained persona. 
> - **Caution:** Do not use this in professional or sensitive chat environments without explicit supervision. Always monitor the agent while it operates on WhatsApp.
> - **Remote Code Execution Risk:** The `shell_execute` functionality interacts directly with your local system. By default, it is restricted to a small allowlist of safe commands to prevent arbitrary execution.

## ⚙️ Prerequisites
- **OS:** Windows 10/11, macOS, or Linux
- **Node.js:** `>= 18.0.0`
- **Browser:** Google Chrome or Microsoft Edge installed locally (used by Playwright)

## 🚀 Installation & Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/yourusername/guru-assistant.git
   cd guru-assistant
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Install Playwright Browsers:**
   Playwright needs to download necessary browser binaries to function.
   ```bash
   npx playwright install
   ```

4. **API Key Setup:**
   You will need a Groq API Key. When the app is running, click the **Settings (gear icon)** to input and securely save your key. 
   
   Alternatively, for local development, you can create a `.env` file in the root directory:
   ```env
   OPENAI_API_KEY=your_groq_api_key_here
   ```
   *(Note: The `OPENAI_API_KEY` name is used natively by the OpenAI SDK, but it must be populated with your Groq API key, as the backend overrides the API base URL to `https://api.groq.com/openai/v1`)*

## 🏃 Running the Application

The architecture requires running the React frontend and the Electron backend concurrently during development. **You must run these commands in separate terminal windows:**

**Terminal 1 (Frontend):**
```bash
npm run dev:react
```

**Terminal 2 (Backend IPC & Window):**
```bash
npm start
```

## 🛠️ Architecture Overview

- **Frontend:** React + Vite + Tailwind/Vanilla CSS (Draggable, glassmorphic UI overlay)
- **Backend IPC:** Node.js (Electron Main Process)
- **Agent Sandbox:** Playwright Extra (Stealth Plugin) attached to native Chrome instances.
- **LLM Pipeline:** OpenAI SDK (configured to Groq Fast-Inference endpoints: `llama-3.3-70b-versatile` and `llama-3.1-8b-instant`).
- **Speech Engine:** OpenAI Whisper API (`whisper-large-v3`) configured for Hinglish/English transcription via captured audio buffers.

### Constraints & Known Limitations
- The assistant evaluates the DOM by extracting interactable elements (`<a>`, `<button>`, `<input>`) mapped to simplistic formatted text. It does not ingest the entire HTML structure.
- "X-Ray Hyperlink Routing": The agent attempts to parse relative URLs natively to bypass anti-bot Overlays (e.g. YouTube). This can fail if the DOM heavily abstracts the underlying semantic HTML.
- Fallback architectures instantly demote the LLM to an 8B class model if rate limits are hit on 70B endpoints.

## 📦 Building Distributables

To build the standalone installer for **Windows**:
```bash
npm run dist
```

To build the standalone package for **Linux (AppImage)**:
```bash
npm run dist:linux
```

> [!IMPORTANT]  
> The `.env` file is explicitly excluded from packaged builds for security purposes. When running the assembled app (.exe / .AppImage), simply click the **Settings ⚙️** icon in the UI to input and securely save your API key.

## 🛡️ License
Open-source under the MIT License.
