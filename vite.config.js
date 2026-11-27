import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// The model and API key live only on the server side (this Node process).
// The browser calls /api/shelf-buddy and never sees either of them.
const MODEL = 'gemini-3.8-flash';

function shelfBuddyApi(env) {
  const handler = async (req, res, next) => {
    if (req.url !== '/api/shelf-buddy') return next();

    const send = (status, body) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(body));
    };

    if (req.method !== 'POST') return send(405, { error: 'Method not allowed' });

    const key = (env.GOOGLE_API_KEY || '').trim();
    if (!key) {
      return send(500, { error: 'Shelf Buddy is not configured. Add GOOGLE_API_KEY to .env.local and restart.' });
    }

    let body = '';
    for await (const chunk of req) body += chunk;
    let system;
    let prompt;
    try {
      ({ system, prompt } = JSON.parse(body || '{}'));
    } catch {
      return send(400, { error: 'Invalid request' });
    }
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 8000) {
      return send(400, { error: 'Invalid request' });
    }

    try {
      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: String(system || '').slice(0, 2000) }] },
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            // The model "thinks" before answering and those tokens count against
            // maxOutputTokens, so keep thinking low and leave room for the reply.
            generationConfig: {
              temperature: 0.35,
              maxOutputTokens: 2048,
              thinkingConfig: { thinkingLevel: 'low' },
            },
          }),
        }
      );
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        return send(upstream.status, { error: 'Shelf Buddy could not answer right now. Please try again.' });
      }

      const candidate = data?.candidates?.[0];
      const text = (candidate?.content?.parts || [])
        .filter((part) => !part.thought)
        .map((part) => part.text || '')
        .join('')
        .trim();
      if (!text) return send(502, { error: 'Shelf Buddy had no answer for that. Try rephrasing.' });

      return send(200, { text: candidate?.finishReason === 'MAX_TOKENS' ? `${text}…` : text });
    } catch {
      return send(502, { error: 'Shelf Buddy is unreachable. Check your internet connection.' });
    }
  };

  return {
    name: 'shelf-buddy-api',
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig(({ mode }) => {
  // Empty prefix loads non-VITE_ vars too; they stay in Node and are never bundled.
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), shelfBuddyApi(env)],
  };
});
