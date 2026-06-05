import { EventEmitter } from 'events';
import { TTSChunkPayload } from '@voice-agent/shared';
import https from 'https';

export interface TTSAdapter {
  synthesize(sessionId: string, sentence: string, sentenceIndex: number, lang?: string): Promise<void>;
  abort(sessionId: string): void;
  on(event: 'chunk', listener: (sessionId: string, data: TTSChunkPayload) => void): this;
  on(event: 'done',  listener: (sessionId: string, sentenceIndex: number) => void): this;
}

// ElevenLabs Flash v2.5 — lowest latency model, streaming PCM output
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID || 'JBFqnCBsd6RMkjVDRZzb'; // George — clear, professional
const ELEVENLABS_MODEL    = 'eleven_flash_v2_5';

export class ElevenLabsTTSService extends EventEmitter implements TTSAdapter {
  private controllers = new Map<string, AbortController>();

  abort(sessionId: string): void {
    const ctrl = this.controllers.get(sessionId);
    if (ctrl) {
      ctrl.abort();
      this.controllers.delete(sessionId);
      console.log(`[tts] ✂ Aborted for ${sessionId.slice(0, 8)}`);
    }
  }

  async synthesize(sessionId: string, sentence: string, sentenceIndex: number): Promise<void> {
    const text = sentence.trim();
    if (!text) return;

    this.abort(sessionId);
    const ctrl = new AbortController();
    this.controllers.set(sessionId, ctrl);

    const t0 = Date.now();
    console.log(`[tts] [${sentenceIndex}] "${text.slice(0, 60)}"`);

    const body = JSON.stringify({
      text,
      model_id: ELEVENLABS_MODEL,
      voice_settings: { stability: 0.5, similarity_boost: 0.75, speed: 1.1 },
      output_format: 'mp3_44100_128',
    });

    return new Promise((resolve) => {
      const req = https.request({
        hostname: 'api.elevenlabs.io',
        path: `/v1/text-to-speech/${ELEVENLABS_VOICE_ID}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'xi-api-key': process.env.ELEVENLABS_API_KEY!,
          'Content-Length': Buffer.byteLength(body),
        },
      }, (res) => {
        if (res.statusCode !== 200) {
          let err = '';
          res.on('data', (c: Buffer) => err += c.toString());
          res.on('end', () => {
            console.error(`[tts] ElevenLabs ${res.statusCode}: ${err}`);
            this.controllers.delete(sessionId);
            this.emit('done', sessionId, sentenceIndex);
            resolve();
          });
          return;
        }

        const chunks: Buffer[] = [];

        res.on('data', (chunk: Buffer) => {
          if (ctrl.signal.aborted) return;
          chunks.push(chunk);
        });

        res.on('end', () => {
          this.controllers.delete(sessionId);
          if (ctrl.signal.aborted) {
            console.log(`[tts] [${sentenceIndex}] aborted`);
            this.emit('done', sessionId, sentenceIndex);
            resolve();
            return;
          }

          const audioBase64 = Buffer.concat(chunks).toString('base64');
          console.log(`[tts] ✓ [${sentenceIndex}] ${Date.now() - t0}ms, ${Buffer.concat(chunks).length} bytes`);
          this.emit('chunk', sessionId, { audioBase64, chunkIndex: 0, sentenceIndex, text } as TTSChunkPayload);
          this.emit('done', sessionId, sentenceIndex);
          resolve();
        });

        res.on('error', (err) => {
          this.controllers.delete(sessionId);
          console.error(`[tts] Error[${sentenceIndex}]:`, err);
          this.emit('done', sessionId, sentenceIndex);
          resolve();
        });
      });

      req.on('error', (err) => {
        this.controllers.delete(sessionId);
        if ((err as NodeJS.ErrnoException).code === 'ECONNRESET' || ctrl.signal.aborted) {
          console.log(`[tts] [${sentenceIndex}] aborted`);
        } else {
          console.error(`[tts] Request error[${sentenceIndex}]:`, err);
        }
        this.emit('done', sessionId, sentenceIndex);
        resolve();
      });

      req.write(body);
      req.end();
    });
  }
}

export const ttsService = new ElevenLabsTTSService();
