require('dotenv').config();
const { OpenAI } = require('openai');
const fs = require('fs');
const path = require('path');
const os = require('os');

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

const GURU_DIR = path.join(os.homedir(), '.guru');
if (!fs.existsSync(GURU_DIR)) fs.mkdirSync(GURU_DIR, { recursive: true });

const PROFILE_FILE = path.join(GURU_DIR, 'whatsapp_profiles.json');

async function trainPersona(contactName, fileContent) {
    try {
        console.log(`Starting persona extraction for: ${contactName}`);
        
        // WhatsApp chat format usually: "Date, Time - Sender: Message"
        // Let's grab the last 1500 lines to fit into the context window of Llama-3-8b.
        const lines = fileContent.split('\n');
        const recentLines = lines.slice(-1500).join('\n'); // Roughly 10-15k chars.

        const prompt = `
You are an expert AI persona extractor. I will provide you with a recent WhatsApp chat history between the user and "${contactName}".
Your goal is to extract the EXACT texting style, personality, tone, common phrases, slang, emoji usage, and abbreviation patterns of the USER (the person replying to ${contactName}, or general style if names are ambiguous). Focus strictly on how the user replies to ${contactName}.

Analyze this chat and create a precise, highly detailed "Style Guide" for an AI to imitate the user completely.
Output as a valid JSON object matching this schema:
{
  "style_guide": "String listing the core tenets of their texting style (e.g. all lowercase, ignores grammar, uses 'lmao', etc.)",
  "common_greetings": ["list", "of", "strings"],
  "common_slang_or_emojis": ["list", "of", "strings"],
  "average_message_length": "Short description (e.g., '1-3 words', 'long paragraphs')"
}

Chat History Sample:
${recentLines}
`;

        const response = await openai.chat.completions.create({
            model: "llama-3.3-70b-versatile",
            messages: [{ role: "user", content: prompt }],
            response_format: { type: "json_object" }
        });

        const profileJson = JSON.parse(response.choices[0].message.content);

        // Load existing profiles or create new
        let profiles = {};
        if (fs.existsSync(PROFILE_FILE)) {
            try {
                profiles = JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf-8'));
            } catch (e) {
                console.error("Could not parse existing profiles file, starting fresh.");
            }
        }

        profiles[contactName.toLowerCase()] = {
            contactName: contactName,
            updatedAt: new Date().toISOString(),
            profile: profileJson
        };

        fs.writeFileSync(PROFILE_FILE, JSON.stringify(profiles, null, 2));
        console.log(`Successfully saved persona for ${contactName}`);

        return "Persona successfully extracted and saved!";
    } catch (err) {
        console.error("Error in trainPersona:", err);
        throw err;
    }
}

function getPersona(contactName) {
    if (!fs.existsSync(PROFILE_FILE)) return null;
    try {
        const profiles = JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf-8'));
        return profiles[contactName.toLowerCase()] || null;
    } catch (e) {
        return null;
    }
}

module.exports = { trainPersona, getPersona, setApiKey };
