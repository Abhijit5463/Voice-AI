# 🧠 Guru - Universal Desktop Assistant

Guru is a next-generation, AI-powered desktop voice assistant. Unlike traditional assistants that rely on hardcoded API integrations to perform a few narrow tasks, Guru possesses **universal visual and physical autonomy**. 

Powered by Groq's insanely fast open-source Llama models and Microsoft's Playwright engine, Guru can listen to your voice commands via the Web Speech API, interpret your intent, visually scan the layout of *any website on the internet*, and physically interact with the DOM (clicking, typing, navigating) just like a human would.

## ✨ Features
- **Stateless ReAct Intelligence Engine:** Evaluates your goals dynamically without relying on pre-programmed scripts.
- **Multilingual Web Speech:** Native Hindi and English live voice transcription via OpenAI Whisper (`"chal guru ho jaa suru"`).
- **WhatsApp Persona Automation:** Upload a chat history export to train Guru on your exact texting style, enabling autonomous messaging that mimics you natively on WhatsApp Web.
- **Self-Healing Automation:** Includes advanced LLM model-fallback architectures (70B -> 8B instantly) and Regex-based selector sanitization to gracefully recover from API rate limits or hallucinated DOM elements.
- **X-Ray Hyperlink Routing:** Bypasses extreme anti-bot framework overlays (like YouTube) by parsing and merging raw relative URLs natively.
- **Desktop Overlay:** Built on Electron + React for a beautiful, draggable, glassmorphic UI.

## 🚀 Installation & Setup
1. Clone the repository and install dependencies:
```bash
npm install
```

2. Include your API Keys:
Create a `.env` file in the root directory:
```env
OPENAI_API_KEY=your_groq_api_key
```

3. Run locally:
```bash
npm run dev:react
npm start
```

4. Build the Windows `.exe` Installer:
```bash
npm run dist
```

## 🛠️ Architecture
- **Frontend:** React + Vite + Tailwind/Vanilla CSS
- **Backend IPC:** Node.js (Electron Main Process)
- **Agent Sandbox:** Playwright Extra (Stealth Plugin)
- **LLM Pipeline:** OpenAI SDK (configured to Groq Fast-Inference endpoints)

## 🛡️ License
Open-source under the MIT License. Feel free to fork and enhance Guru's physical interaction suite!
