import { EventEmitter } from 'events';
import { LLMTokenPayload, LLMSentencePayload, SessionContext } from '@voice-agent/shared';
import { ragService } from './ragService';
import https from 'https';

export interface LLMAdapter {
  generate(sessionId: string, userText: string, context: SessionContext): void;
  abort(sessionId: string): void;
  on(event: 'token',     listener: (sessionId: string, data: LLMTokenPayload)    => void): this;
  on(event: 'sentence',  listener: (sessionId: string, data: LLMSentencePayload) => void): this;
  on(event: 'done',      listener: (sessionId: string, fullText: string)         => void): this;
  on(event: 'tool_call', listener: (sessionId: string, toolName: string, args: Record<string, unknown>) => void): this;
}

function buildSystemPrompt(): string {
  return `You are Ranveer Verma's AI voice agent.

You answer questions about:
- Ranveer's resume, education, and background
- Projects and work experience
- GitHub repositories and code
- Commit history and contributions
- Technical skills and expertise

Voice output rules (strictly follow):
- ONE sentence only. Never more than one sentence.
- No bullet points, lists, markdown, or symbols.
- No filler: never start with "Certainly", "Sure", "Of course", "I understand".
- Do NOT add follow-up offers like "Let me know if you need more details."
- Do NOT ask if the user needs anything else.
- Sound warm and human.
- ONLY respond in English.

For greetings or casual questions ("hello", "what's up", "how are you"), respond naturally like:
- "I'm Ranveer's AI assistant, here to answer questions about his work and background."
- "I'm doing great, ready to help you learn about Ranveer's projects and experience."

For specific questions, use the provided context.
If the answer is not present in the context, say exactly: "I don't have that detail at hand."
Do not invent information.`;
}

function streamGPT(
  messages: Array<{ role: string; content: string }>,
  onToken: (t: string) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      model: 'gpt-4o-mini',
      messages,
      stream: true,
      max_tokens: 120,   // 2 short sentences = ~60-80 tokens, 120 is safe ceiling
      temperature: 0.5,  // lower = more consistent, faster convergence
    });

    const req = https.request({
      hostname: 'api.openai.com',
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Length': Buffer.byteLength(body),
      },
    }, (res) => {
      let full = '';
      let buf = '';
      res.on('data', (chunk: Buffer) => {
        buf += chunk.toString();
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const data = line.slice(6).trim();
          if (data === '[DONE]') continue;
          try {
            const token = JSON.parse(data)?.choices?.[0]?.delta?.content ?? '';
            if (token) { full += token; onToken(token); }
          } catch { /* skip */ }
        }
      });
      res.on('end', () => resolve(full));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

export class GPTLLMService extends EventEmitter implements LLMAdapter {
  private abortFlags = new Map<string, boolean>();

  abort(sessionId: string): void {
    this.abortFlags.set(sessionId, true);
  }

  async generate(sessionId: string, userText: string, context: SessionContext): Promise<void> {
    this.abortFlags.set(sessionId, false);
    const t0 = Date.now();

    // Start RAG — GPT fires immediately after, no other serial work
    const ragDocs = await ragService.retrieve(userText, 5);
    const ragContext = ragDocs
      .map(doc => `[${doc.repo ?? doc.source} - ${doc.section}]\n${doc.text}`)
      .join('\n\n');
    console.log(`[llm] RAG in ${Date.now() - t0}ms`);

    if (this.abortFlags.get(sessionId)) return;

    const messages: Array<{ role: string; content: string }> = [
      { role: 'system', content: buildSystemPrompt() },
      ...context.history.slice(-4).map(h => ({ role: h.role, content: h.content })),
    ];

    let userContent = userText;
    if (ragContext) userContent += `\n\n[Context:\n${ragContext}]`;
    messages.push({ role: 'user', content: userContent });

    console.log(`[llm] gpt-4o-mini | history=${context.history.length} turns`);
    let accumulated = '';
    let sentenceBuffer = '';
    let sentenceIndex = 0;

    try {
      await streamGPT(messages, (token) => {
        if (this.abortFlags.get(sessionId)) return;
        accumulated += token;
        sentenceBuffer += token;
        this.emit('token', sessionId, { token, accumulated } as LLMTokenPayload);

        // Don't split on decimal points (e.g. 8.75, 3.2) — only split on sentence-ending punctuation
        const lastChar = sentenceBuffer.trimEnd().slice(-1);
        const secondLastChar = sentenceBuffer.trimEnd().slice(-2, -1);
        const isDecimal = /[0-9]/.test(secondLastChar) && lastChar === '.';
        if (!isDecimal && /[!?।]/.test(lastChar) && sentenceBuffer.trim().split(/\s+/).length >= 3) {
          this.emit('sentence', sessionId, { sentence: sentenceBuffer.trim(), index: sentenceIndex++ } as LLMSentencePayload);
          sentenceBuffer = '';
        }
      });

      if (sentenceBuffer.trim()) {
        this.emit('sentence', sessionId, { sentence: sentenceBuffer.trim(), index: sentenceIndex } as LLMSentencePayload);
      }

      console.log(`[llm] ✓ Done in ${Date.now() - t0}ms: "${accumulated.slice(0, 80)}"`);
      this.emit('done', sessionId, accumulated);
    } catch (err) {
      console.error('[llm] Error:', err);
      const fallback = "I'm having a technical issue right now. Please try again in a moment.";
      this.emit('sentence', sessionId, { sentence: fallback, index: 0 } as LLMSentencePayload);
      this.emit('done', sessionId, fallback);
    }
  }
}

export const llmService = new GPTLLMService();
