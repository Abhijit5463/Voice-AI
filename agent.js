require('dotenv').config();
const { OpenAI } = require('openai');
const { chromium } = require('playwright-extra');
const stealth = require('puppeteer-extra-plugin-stealth')();
chromium.use(stealth);
const { exec } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getPersona } = require('./persona');

let openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: "https://api.groq.com/openai/v1"
});

function setApiKey(key) {
    if (key) {
        process.env.OPENAI_API_KEY = key;
        openai = new OpenAI({
            apiKey: key,
            baseURL: "https://api.groq.com/openai/v1"
        });
    }
}

let browser = null;
let page = null;

const tools = [
    {
        type: "function",
        function: {
            name: "shell_execute",
            description: "Execute a command in the underlying operating system shell. Use this to open local apps (e.g. 'start chrome'/'notepad' on Win, 'xdg-open'/'gedit' on Linux) or perform system tasks.",
            parameters: {
                type: "object",
                properties: {
                    command: { type: "string" }
                },
                required: ["command"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "browser_navigate",
            description: "Opens a visible automated browser window and navigates to the given URL.",
            parameters: {
                type: "object",
                properties: {
                    url: { type: "string" }
                },
                required: ["url"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "browser_get_dom",
            description: "Returns a simplified text representation of the current web page, including interactable elements and their text.",
            parameters: {
                type: "object",
                properties: {
                    dummy: { type: "string", description: "Ignore this parameter" }
                }
            }
        }
    },
    {
        type: "function",
        function: {
            name: "browser_click",
            description: "Click an element on the current web page using a CSS selector or text match. Use browser_get_dom first to know what to click.",
            parameters: {
                type: "object",
                properties: {
                    selector: { type: "string", description: "CSS selector or text to click" }
                },
                required: ["selector"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "browser_type",
            description: "Type text into an input field on the current web page.",
            parameters: {
                type: "object",
                properties: {
                    selector: { type: "string", description: "CSS selector for the input field" },
                    text: { type: "string", description: "The text to type" },
                    pressEnter: { type: "boolean", description: "Whether to press Enter after typing" }
                },
                required: ["selector", "text", "pressEnter"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "finish_task",
            description: "Call this when the user's request has been fully completed or we hit a wall where user input is required.",
            parameters: {
                type: "object",
                properties: {
                    message: { type: "string", description: "Final message to display to the user" }
                },
                required: ["message"]
            }
        }
    }
];

async function handleToolCall(toolCall, onUpdate) {
    const name = toolCall.function.name;
    let args;
    try {
        args = JSON.parse(toolCall.function.arguments);
    } catch (e) {
        return `Action failed: Tool arguments for '${name}' are not valid JSON. Ensure your arguments object is correctly formatted.`;
    }
    
    onUpdate(`Executing Action: ${name}(${JSON.stringify(args)})`);
    console.log(`Executing ${name}:`, args);

    try {
        if (name === 'shell_execute') {
            const allowedPrefixes = [
                // Windows
                'start chrome', 'calc', 'notepad', 'explorer',
                // Linux / macOS
                'google-chrome', 'gnome-calculator', 'xdg-open', 'gedit', 'nautilus', 'open'
            ];
            const isSafe = allowedPrefixes.some(cmd => args.command.toLowerCase().startsWith(cmd));
            if (!isSafe) {
                return `Action failed: SEC_VIOLATION. For safety, 'shell_execute' is restricted. Command '${args.command}' is not on the allowlist.`;
            }
            return new Promise((resolve) => {
                exec(args.command, (error, stdout, stderr) => {
                    resolve(error ? `Error: ${stderr}` : `Success: ${stdout}`);
                });
            });
        }
        
        if (name === 'browser_navigate') {
            if (!browser) {
                try {
                    // Try to attach natively to the user's installed Google Chrome for portability
                    browser = await chromium.launch({ headless: false, channel: 'chrome' });
                } catch (e) {
                    // Fallback to Microsoft Edge if Chrome isn't installed
                    browser = await chromium.launch({ headless: false, channel: 'msedge' });
                }
                page = await browser.newPage();
            }
            
            let formattedUrl = args.url;
            if (formattedUrl.startsWith('/')) {
                // Handle relative links (like /watch?v=XYZ) by prepending the current domain
                const baseDomain = (page && page.url().startsWith('http')) ? new URL(page.url()).origin : 'https://www.youtube.com';
                formattedUrl = baseDomain + formattedUrl;
            } else if (!formattedUrl.startsWith('http')) {
                // Handle bare links (like youtube.com)
                formattedUrl = `https://${formattedUrl}`;
            }

            await page.goto(formattedUrl, { waitUntil: 'domcontentloaded' });
            return `Navigated to ${formattedUrl}. STRONGLY RECOMMENDED: Call browser_get_dom next to read the page!`;
        }
        
        if (name === 'browser_get_dom') {
            if (!page) return "Error: No active browser.";
            
            // Wait a long moment for heavy dynamic content (like YouTube searches) to finish rendering
            await new Promise(r => setTimeout(r, 4000));
            
            const simplifiedDom = await page.evaluate(() => {
                // Return simple text representation of interactive elements
                const interactive = Array.from(document.querySelectorAll('a, button, input, [role="button"], textarea'));
                return interactive.map(el => {
                    const tag = el.tagName.toLowerCase();
                    const textContent = (el.textContent || el.value || '').trim();
                    const hintText = (el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').trim();
                    const text = (textContent || hintText || '').substring(0, 45); // Keep enough for titles
                    
                    const id = el.id ? `#${el.id}` : '';
                    const cls = el.className && typeof el.className === 'string' ? `.${el.className.split(' ')[0]}` : '';
                    const rawHref = el.getAttribute('href');
                    const href = rawHref ? ` href="${rawHref}"` : '';
                    
                    // Critical semantic heuristic
                    const isInput = tag === 'input' || tag === 'textarea';
                    const isSearch = id.toLowerCase().includes('search') || text.toLowerCase().includes('search');
                    const isLongText = text && text.length > 15;
                    
                    if (isInput || isSearch || isLongText) {
                        return `[${tag}${id}${cls}${href}] "${text}"`;
                    }
                    return '';
                }).filter(t => t).slice(0, 60).join('\n'); // Safely expanded to 60 elements to ensure inputs aren't cut off
            });
            return simplifiedDom || "No interactive elements found.";
        }
        
        if (name === 'browser_click') {
            if (!page) return "Error: No active browser.";
            try {
                let cleanSel = args.selector;
                if (cleanSel && cleanSel.startsWith('[')) {
                    const matchText = cleanSel.match(/"([^"]+)"/);
                    if (matchText) cleanSel = matchText[1]; // Extract just the text
                }
                
                const el = page.locator(cleanSel).filter({ state: 'visible' }).first();
                await el.scrollIntoViewIfNeeded();
                await page.waitForTimeout(500); // Wait for potential sticky headers to move
                await el.click({ timeout: 4000 });
                return "Click successful via selector.";
            } catch (e) {
                try {
                    let textSel = args.selector;
                    if (textSel && textSel.startsWith('[')) {
                        const matchText = textSel.match(/"([^"]+)"/);
                        if (matchText) textSel = matchText[1];
                    }
                    const elText = page.locator(`text=${textSel}`).filter({ state: 'visible' }).first();
                    await elText.scrollIntoViewIfNeeded();
                    await page.waitForTimeout(500);
                    await elText.click({ timeout: 4000 });
                    return "Click successful via text matching. STRONGLY RECOMMENDED: Call browser_get_dom next to observe changes.";
                } catch (err2) {
                    return `Action failed: Could not find or click element matching '${args.selector}'`;
                }
            }
        }

        if (name === 'browser_type') {
            if (!page) return "Error: No active browser.";
            try {
                let cleanSel = args.selector;
                if (cleanSel && cleanSel.startsWith('[')) {
                    const matchCSS = cleanSel.match(/^\[([^\]]+)\]/);
                    if (matchCSS) cleanSel = matchCSS[1]; // Extract just the css class if possible
                }
                const locator = page.locator(cleanSel).filter({ state: 'visible' }).first();
                await locator.click({ timeout: 5000, force: true }); // Focus the element
                await page.waitForTimeout(300);
                await locator.fill(''); // Clear existing text
                await page.keyboard.type(args.text, { delay: 50 }); // Type like a real human
                
                if (args.pressEnter === true || args.pressEnter === "true") {
                    await page.waitForTimeout(500); // Give JS time to register
                    await page.keyboard.press('Enter');
                    return `Typed '${args.text}' and pressed Enter. The page updated. STRONGLY RECOMMENDED: Call browser_get_dom next to see the new search results!`;
                }
                return `Typed '${args.text}'.`;
            } catch (error) {
                return `Action failed: ${error.message}. Try a different selector.`;
            }
        }

        if (name === 'finish_task') {
            return args.message;
        }

    } catch (error) {
        return `Action failed: ${error.message}`;
    }
    
    return "Unknown tool.";
}

let pastCommands = [];

async function runAgentLoop(command, onUpdate) {
    onUpdate("Thinking about how to execute: " + command);
    
    const lwCmd = command.toLowerCase();
    if (lwCmd.includes('whatsapp') || lwCmd.includes('chatting')) {
        let contactMatch = lwCmd.match(/(?:with|to|chat(?:ting)?\s*(?:with|to)?)\s+([a-zA-Z0-9\s]+)/i) || lwCmd.match(/([a-zA-Z0-9\s]+)\s+on\s+whatsapp/i);
        let contactName = contactMatch ? contactMatch[1].replace(/on whatsapp|on whatsapp/gi, '').trim() : "Current Chat";
        return await startWhatsAppLoop(contactName, onUpdate);
    }

    let currentGoal = command;
    let actionHistory = "Steps taken so far:\n(None)";
    let currentUrl = page ? page.url() : "None";
    
    // Truncate pastCommands so we don't blow up the Groq Token Limits
    if (pastCommands.length > 3) pastCommands = pastCommands.slice(-3);

    let loopCount = 0;
    try {
        while (loopCount < 10) {
            loopCount++;
            
            const prompt = `User's Latest Command: ${currentGoal}

Context of previous commands in this session:
${pastCommands.length > 0 ? pastCommands.join('\n') : "None"}

Current Active Browser URL: ${currentUrl}

${actionHistory}

Available Tools you can use (ONLY USE THESE):
${JSON.stringify(tools.map(t => ({ name: t.function.name, description: t.function.description, parameters: t.function.parameters })), null, 2)}

Review the steps taken so far. Decide your NEXT SINGLE STEP to progress towards the goal. DO NOT REPEAT steps already completed successfully.
IMPORTANT: You MUST ONLY output a valid JSON object.`;
            
            const messages = [
                { role: "system", content: "You are Guru, an intelligent Agent. You must respond strictly in valid JSON format matching this specific structure: { \"tool\": \"tool_name\", \"arguments\": { \"key\": \"value\" } }. If the Active URL is already the target website, DO NOT call browser_navigate. IMPORTANT: If you see an element with an `href` attribute (like `href=\"/watch?v=123\"`) and you want to click it, DO NOT USE browser_click! Instead, extract the link and use browser_navigate directly to the full URL (e.g. \"https://youtube.com/watch?v=123\"). If you are done, use the finish_task tool." },
                { role: "user", content: prompt }
            ];
            
            let response;
            let currentModel = "llama-3.3-70b-versatile"; // Prefer the smartest model
            let rateLimitRetries = 0;
            
            while (true) {
                try {
                    response = await openai.chat.completions.create({
                        model: currentModel,
                        messages: messages,
                        response_format: { type: "json_object" }
                    });
                    break; // Success! Break retry loop
                } catch (completionError) {
                    if (completionError.status === 429 || (completionError.message && completionError.message.includes('429'))) {
                        rateLimitRetries++;
                        if (rateLimitRetries === 1) {
                            onUpdate("API limit hit for 70b. Instantly falling back to 8b-instant model...");
                            currentModel = "llama-3.1-8b-instant"; // Fall back to model with 5x higher limits
                            continue;
                        } else if (rateLimitRetries < 4) {
                            onUpdate(`Both models rate limited. Throttling for ${rateLimitRetries * 3} seconds...`);
                            await new Promise(r => setTimeout(r, rateLimitRetries * 3000));
                            continue;
                        } else {
                            throw new Error("Critical Rate Limit: You have completely exhausted your Groq Free-Tier Tokens. Please wait exactly 1 minute and try again.");
                        }
                    }
                    throw completionError; // Throw other errors
                }
            }

            const content = response.choices[0].message.content;
            let parsed;
            try {
                parsed = JSON.parse(content);
            } catch (e) {
                if (actionHistory.includes("(None)")) actionHistory = "Steps taken so far:\n";
                actionHistory += `- Sent invalid JSON. Must output pure JSON.\n`;
                continue;
            }

            if (parsed.tool) {
                const toolCall = {
                    function: {
                        name: parsed.tool,
                        arguments: typeof parsed.arguments === 'string' ? parsed.arguments : JSON.stringify(parsed.arguments || {})
                    }
                };
                
                const actionResult = await handleToolCall(toolCall, onUpdate);
                console.log(`Tool Result for ${parsed.tool}:`, actionResult);
                
                // Update currentUrl if navigated
                if (page) currentUrl = page.url();
                
                if (actionHistory.includes("(None)")) actionHistory = "Steps taken so far:\n";
                actionHistory += `- Action: ${parsed.tool}\n  Result: ${typeof actionResult === 'string' ? actionResult.substring(0, 500) : JSON.stringify(actionResult).substring(0, 500)}\n`;
                
                if (parsed.tool === 'finish_task') {
                    onUpdate(`Task complete: ${actionResult}`);
                    pastCommands.push(`User asked: "${command}" -> Result: ${actionResult}`);
                    return actionResult; // Found terminal state
                }
            } else {
                onUpdate(content);
                pastCommands.push(`User asked: "${command}" -> Response: ${content}`);
                return content;
            }
        }
    } catch (apiError) {
        const errMsg = `OpenAI API Error: ${apiError.message || apiError.code}`;
        console.error(errMsg);
        onUpdate(`Agent error: ${errMsg}`);
        return errMsg;
    }
    
    onUpdate("Max iterations reached.");
    pastCommands.push(`User asked: "${command}" -> Failed.`);
    return "Max iterations reached.";
}

async function transcribeAudio(buffer) {
    const tempFilePath = path.join(os.tmpdir(), `guru_audio_${Date.now()}.webm`);
    try {
        fs.writeFileSync(tempFilePath, Buffer.from(buffer));
        const stats = fs.statSync(tempFilePath);
        console.log(`Audio chunk saved: ${stats.size} bytes`);
        if (stats.size < 500) {
            return "Audio was too short or empty. Please speak a bit louder/longer.";
        }

        const transcription = await openai.audio.transcriptions.create({
            file: fs.createReadStream(tempFilePath),
            model: "whisper-large-v3",
            prompt: "User speaking mixed English and Hindi (Hinglish): chal guru ho jaa suru, open youtube, zomato pe search karo."
        });
        
        return transcription.text;
    } catch (error) {
        console.error("Whisper API Error:", error.message || error);
        throw error;
    } finally {
        if (fs.existsSync(tempFilePath)) {
            fs.unlinkSync(tempFilePath);
        }
    }
}

async function startWhatsAppLoop(contactName, onUpdate) {
    onUpdate(`Starting WhatsApp Automation Loop for contact: ${contactName}`);
    
    const personaData = getPersona(contactName);
    if (!personaData) {
        onUpdate(`Warning: No trained persona found for ${contactName}. I will use my default polite tone.`);
    } else {
        onUpdate(`Loaded Persona Profile for: ${contactName}`);
    }

    if (!browser) {
        try {
            browser = await chromium.launch({ headless: false, channel: 'chrome' });
        } catch (e) {
            browser = await chromium.launch({ headless: false, channel: 'msedge' });
        }
        page = await browser.newPage();
    }

    onUpdate("Navigating to WhatsApp Web...");
    await page.goto('https://web.whatsapp.com', { waitUntil: 'domcontentloaded' });
    
    onUpdate("Please scan the QR code if you aren't logged in. Waiting for chats to load...");
    
    // Wait until the search box or message list is visible (meaning we are logged in)
    try {
        await page.waitForSelector('div[contenteditable="true"], p.selectable-text, button[aria-label="New chat"], div[title="Search input textbox"]', { timeout: 60000 });
    } catch {
        return "Timed out waiting for WhatsApp login. Please make sure you scan the QR code within 60 seconds.";
    }

    if (contactName.toLowerCase() !== "current chat") {
        onUpdate("Logged in securely. Searching for contact...");
        await page.waitForTimeout(2000); // Let UI settle

        try {
            let searchBox = page.locator('#side div[contenteditable="true"]').first();
            if (await searchBox.count() === 0) {
                const newChat = page.locator('button[aria-label="New chat"], div[title="New chat"]').first();
                await newChat.click({ timeout: 5000 });
                await page.waitForTimeout(1000);
                searchBox = page.locator('#side div[contenteditable="true"]').first();
            }

            const selectAllKey = process.platform === 'darwin' ? 'Meta+A' : 'Control+A';
            await searchBox.click({ timeout: 5000 });
            await page.waitForTimeout(500);
            await page.keyboard.press(selectAllKey);
            await page.keyboard.press('Backspace');
            await page.keyboard.type(contactName, { delay: 100 });
            await page.waitForTimeout(2500); // Wait for search results
            
            await page.keyboard.press('ArrowDown');
            await page.keyboard.press('Enter');
            onUpdate(`Opened chat with ${contactName}. Entering continuous monitoring loop...`);
        } catch (e) {
            return `Failed to find contact ${contactName}. Details: ${e.message}`;
        }
    } else {
        onUpdate("Using currently active chat. Entering continuous monitoring loop...");
        await page.waitForTimeout(1000);
    }

    const personaPrompt = personaData 
        ? `You must reply exactly matching this style profile: ${JSON.stringify(personaData.profile)}` 
        : `Reply politely and concisely.`;

    let lastRespondedMessage = "";

    // The Continuous Loop
    while (true) {
        try {
            // Re-check every 5 seconds
            await page.waitForTimeout(5000);
            
            // Get all incoming messages
            // In WhatsApp Web, incoming messages usually have a class like 'message-in'
            const messageElements = await page.locator('div.message-in').elementHandles();
            if (messageElements.length === 0) continue;

            const lastMessageEl = messageElements[messageElements.length - 1];
            
            // To ensure we don't accidentally parse out of order DOM redraws, 
            // extract the text and keep formatting intact. Removing timestamps or metadata is harder 
            // but relying on string equality of the full bubble prevents duplicate responses.
            const rawText = await lastMessageEl.innerText();
            const cleanText = rawText.trim(); 
            
            if (cleanText && cleanText !== lastRespondedMessage) {
                onUpdate(`New message from ${contactName}:\n"${cleanText}"`);
                onUpdate(`Generating persona response...`);
                
                // Call Groq LLM
                const response = await openai.chat.completions.create({
                    model: "llama-3.3-70b-versatile",
                    messages: [
                        { role: "system", content: `You are replying to a WhatsApp message from ${contactName}. ${personaPrompt} \nDO NOT include quotes around your reply. ONLY output the raw message you want to send.` },
                        { role: "user", content: `They just said: "${cleanText}"` }
                    ],
                    temperature: 0.7
                });
                
                const replyText = response.choices[0].message.content.trim();
                onUpdate(`Reply planned: "${replyText}"`);

                // Type and Send
                let messageInput = page.locator('#main div[contenteditable="true"]').first();
                if (await messageInput.count() === 0) {
                    messageInput = page.locator('div[title="Type a message"] p, div[contenteditable="true"]').last();
                }
                const selectAllKey = process.platform === 'darwin' ? 'Meta+A' : 'Control+A';
                await messageInput.click({ timeout: 5000 });
                await page.waitForTimeout(500);
                await page.keyboard.press(selectAllKey);
                await page.keyboard.press('Backspace');
                await page.keyboard.type(replyText, { delay: 50 });
                await page.waitForTimeout(500);
                await page.keyboard.press('Enter');
                
                onUpdate(`Sent successfully! Waiting for next message...`);
                lastRespondedMessage = cleanText;
            }
        } catch (err) {
            onUpdate(`Loop Non-Fatal Error: ${err.message}. Retrying...`);
        }
    }
}

module.exports = { runAgentLoop, transcribeAudio, setApiKey };
