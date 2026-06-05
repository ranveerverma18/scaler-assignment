import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), 'backend/.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
import express from 'express';
import cors from 'cors';
import http from 'http';
import { WebSocketServer } from 'ws';
import { handleWebSocketConnection } from './modules/wsHandler';
import { mcpRouter } from './routes/mcp';
import { ragService } from './services/ragService';

const app = express();
app.use(cors());
app.use(express.json());

app.use('/api/mcp', mcpRouter);
app.get('/health', (_req, res) => res.json({ status: 'ok', ts: Date.now() }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', handleWebSocketConnection);

// Common portfolio questions — pre-embed at startup so cache is hot for first user query
const WARMUP_QUERIES = [
  'CGPA grade point average academic background',
  'experience internship work Samsung PRISM',
  'projects GitHub repositories source code',
  'skills technologies programming languages Java Python',
  'research publications work',
  'about Ranveer Verma education BMS College',
  'commit history contributions',
];

const PORT = process.env.PORT || 8081;
server.listen(PORT, async () => {
  console.log(`[server] HTTP + WS listening on http://localhost:${PORT}`);
  console.log(`[server] WebSocket endpoint: ws://localhost:${PORT}/ws`);
  console.log(`[server] OPENAI_API_KEY loaded: ${!!process.env.OPENAI_API_KEY}`);
  console.log(`[server] SARVAM_API_KEY loaded: ${!!process.env.SARVAM_API_KEY}`);

  try {
    await Promise.all(WARMUP_QUERIES.map(q => ragService.retrieve(q, 1).catch(() => {})));
    console.log(`[server] RAG warmed up (${WARMUP_QUERIES.length} queries cached)`);
  } catch (e) {
    console.warn('[server] RAG warmup failed (non-fatal):', e);
  }
});
