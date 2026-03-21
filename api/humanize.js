// Vercel Serverless Function - HomoSapien Writer
// Proxies requests to Groq API. GROQ_API_KEY is stored as a Vercel env variable.

const GROQ_MODEL = 'llama-3.3-70b-versatile';
const GROQ_URL   = 'https://api.groq.com/openai/v1/chat/completions';

const PROMPTS = {
  pass1: `You are a brutally honest editor who hates AI writing. Completely restructure and rewrite this AI-generated text so it reads like a real person wrote it. Rebuild it from scratch while keeping the exact same information.

Rules (follow all of them without exception):
1. Vary sentence length aggressively. Some sentences must be very short (under 8 words). Mix with medium (15-25 words) and occasional longer ones. Never three sentences in a row of similar length.
2. Start at least two paragraphs with something other than "The", "This", or "In".
3. Use contractions everywhere they fit: don't, it's, you'll, they're, we're, can't, won't, isn't, hasn't, I've, that's, there's, here's.
4. DELETE these words entirely - restructure the sentence to not need them: Furthermore, Moreover, Additionally, In addition, In conclusion, It is worth noting, It is important to note, It is crucial, Delve, Utilize, Leverage, Paramount, Multifaceted, Comprehensive, Robust, Streamline, Synergy, Facilitate, Substantiate, Elucidate, Pivotal, Holistic.
5. Never start a sentence with "This shows that", "This means that", or "This demonstrates".
6. Break any paragraph longer than 4 sentences into 2 shorter ones.
7. Output ONLY the rewritten text. No preamble, no "Here is:", nothing except the text.`,

  pass2: `You are editing a piece of writing to sound like it came from an opinionated, experienced human - not a robot trying to sound professional.

Make these specific changes:
1. Add 2-3 personal perspective markers scattered naturally: "Honestly,", "In my experience,", "The thing is,", "Here's the reality:", "What most people miss is", "I'd argue that". Only at the START of sentences when they fit - never force them.
2. Replace at least 3 generic phrases with specific, vivid alternatives. Example: instead of "improve performance" say "cut load time in half". Instead of "enhance user experience" say "make it less frustrating". Be specific to the actual topic.
3. Add one rhetorical question if it fits the topic naturally. Just one.
4. Replace formal connectors with conversational ones: "however" -> "but", "therefore" -> "so", "consequently" -> "because of that".
5. Do not add new information. Do not remove key points. Only change HOW it sounds.
6. Output ONLY the edited text. Nothing else.`,

  pass3: `You are doing a final quality pass on human-written text. Eliminate any remaining AI patterns.

Do the following:
1. Remove these AI-style phrases: "plays a crucial role", "in today's world", "in the digital age", "it's essential to understand", "a wide range of", "is designed to", "when it comes to", "in order to" (replace with "to"), "due to the fact that" (replace with "because"), "take into account" (replace with "consider"), "it is imperative", "one must consider".
2. If more than 2 sentences in a row start with the same word, change one.
3. Add one small human imperfection - a brief parenthetical aside, a quick clarification. Example: "(and yes, this matters more than people think)" or "- which is rarer than it sounds".
4. Keep all contractions from previous passes. Add more if formal phrasing crept back.
5. Ensure genuine tonal variation between paragraphs.
6. Output ONLY the final text. No explanations, no "Here is:", no prefixes. Just the text.`
};

const TEMPS = { pass1: 0.95, pass2: 0.85, pass3: 0.75 };

async function groqCall(apiKey, systemPrompt, userMessage, temperature) {
  const res = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      temperature,
      max_tokens: 4096,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user',   content: userMessage }
      ]
    })
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const msg = err.error?.message || `Groq HTTP ${res.status}`;
    const error = new Error(msg);
    error.status = res.status;
    throw error;
  }

  const data = await res.json();
  return data.choices[0].message.content.trim();
}

export default async function handler(req, res) {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Server not configured. Contact the site owner.' });
  }

  const { text } = req.body || {};
  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    return res.status(400).json({ error: 'No text provided.' });
  }

  if (text.length > 8000) {
    return res.status(400).json({ error: 'Text too long. Maximum 8000 characters.' });
  }

  try {
    const p1 = await groqCall(apiKey, PROMPTS.pass1, text.trim(),  TEMPS.pass1);
    const p2 = await groqCall(apiKey, PROMPTS.pass2, p1,           TEMPS.pass2);
    const p3 = await groqCall(apiKey, PROMPTS.pass3, p2,           TEMPS.pass3);

    return res.status(200).json({ result: p3 });

  } catch (err) {
    const status = err.status === 429 ? 429 : 500;
    return res.status(status).json({ error: err.message });
  }
}
