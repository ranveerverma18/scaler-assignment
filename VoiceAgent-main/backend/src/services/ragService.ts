import { index } from "./pineconeService";
import { createEmbedding } from "./embedService";

export interface RetrievedChunk {
  text: string;
  source: string;
  type?: string;
  repo?: string;
  section?: string;
}

// Cache embeddings to avoid redundant OpenAI API calls for identical queries
const embeddingCache = new Map<string, number[]>();

async function getEmbedding(query: string): Promise<number[]> {
  const key = query.trim().toLowerCase();
  if (embeddingCache.has(key)) return embeddingCache.get(key)!;
  const embedding = await createEmbedding(query);
  embeddingCache.set(key, embedding);
  return embedding;
}

// Map Devanagari words to English equivalents — keeps surrounding context intact
const DEVANAGARI_MAP: [RegExp, string][] = [
  [/सीजीपीए|सीजीपीआर/g,        'CGPA grade point average'],
  [/एक्सपीरियंस/g,              'experience work history'],
  [/स्किल्स|स्किल/g,            'skills technologies'],
  [/प्रोजेक्ट्स|प्रोजेक्ट/g,   'projects'],
  [/इंटर्न/g,                   'internship intern'],
  [/रिसर्च/g,                   'research'],
  [/रणवीर/g,                    'Ranveer'],
  [/एजुकेशन|एजुकेशन/g,          'education academic'],
  [/यूनिवर्सिटी|कॉलेज/g,        'university college'],
  [/टेक्नोलॉजी|टेक्नोलॉजीज/g,  'technology technologies'],
  [/कमिट/g,                     'commit history'],
  [/रिपो|रेपो/g,                'repository GitHub'],
  [/अबाउट/g,                    'about'],
  [/टेल/g,                      'tell'],
  [/व्हाट/g,                    'what'],
  [/व्हेयर|वेयर/g,              'where'],
  [/हिज/g,                      'his'],
  [/योर/g,                      'your'],
  [/हैज़|हैज/g,                 'has'],
  // Strip any remaining Devanagari characters after substitutions
  [/[\u0900-\u097F]+/g,          ''],
];

function normalizeQuery(query: string): string {
  let result = query;
  for (const [pattern, replacement] of DEVANAGARI_MAP) {
    result = result.replace(pattern, replacement);
  }
  result = result.replace(/\s+/g, ' ').trim();
  // If normalization wiped everything, fall back to original
  return result.length > 2 ? result : query;
}

export const ragService = {
  async retrieve(
    query: string,
    topK = 5,
    filter?: { type?: string; source?: string; repo?: string }
  ): Promise<RetrievedChunk[]> {
    const t1 = Date.now();
    const normalized = normalizeQuery(query);
    const embedding = await getEmbedding(normalized);
    console.log(`[rag] Embedding: ${Date.now() - t1}ms${normalized !== query ? ` (normalized: "${normalized}")` : ''}`);

    const t2 = Date.now();
    const results = await index().query({
      vector: embedding,
      topK,
      includeMetadata: true,
      filter: filter as any,
    });
    console.log(`[rag] Pinecone: ${Date.now() - t2}ms`);

    return (
      results.matches?.map(match => ({
        text: String(match.metadata?.text ?? ""),
        source: String(match.metadata?.source ?? ""),
        type: String(match.metadata?.type ?? ""),
        repo: String(match.metadata?.repo ?? ""),
        section: String(match.metadata?.section ?? ""),
      })) ?? []
    );
  },
};
