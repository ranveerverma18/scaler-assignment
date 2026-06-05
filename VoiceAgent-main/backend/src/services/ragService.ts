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
  [/हेलो|नमस्ते/g,               'hello'],
  [/व्हाट्स अप|क्या हाल है/g,    'what is up'],
  [/आपका नाम क्या है/g,          'what is your name'],
  [/नाम/g,                       'name'],
  [/सीजीपीए|सीजीपीआर/g,          'CGPA grade point average'],
  [/एक्सपीरियंस|अनुभव/g,         'experience work history'],
  [/स्किल्स|स्किल|कौशल/g,       'skills technologies'],
  [/प्रोजेक्ट्स|प्रोजेक्ट|परियोजना/g, 'projects'],
  [/इंटर्न|इंटर्नशिप/g,          'internship intern'],
  [/रिसर्च|शोध/g,                'research'],
  [/रणवीर/g,                     'Ranveer'],
  [/एजुकेशन|शिक्षा/g,            'education academic'],
  [/यूनिवर्सिटी|कॉलेज|विश्वविद्यालय/g, 'university college'],
  [/टेक्नोलॉजी|टेक्नोलॉजीज|प्रौद्योगिकी/g, 'technology technologies'],
  [/कमिट/g,                      'commit history'],
  [/रिपो|रेपो|रिपॉजिटरी/g,       'repository GitHub'],
  [/गिटहब/g,                     'GitHub'],
  [/अबाउट|बारे में/g,            'about'],
  [/टेल|बताओ|बताइए/g,           'tell'],
  [/व्हाट|क्या/g,                'what'],
  [/व्हेयर|वेयर|कहाँ/g,          'where'],
  [/हिज|उसका|उनका/g,            'his'],
  [/योर|आपका|तुम्हारा/g,         'your'],
  [/हैज़|हैज|है/g,               'has is'],
  [/हू|कौन/g,                    'who'],
  [/वर्क|काम|कार्य/g,            'work'],
  // Only strip remaining Devanagari if it hasn't been mapped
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
    // Skip normalization - use query as-is
    const embedding = await getEmbedding(query);
    console.log(`[rag] Embedding: ${Date.now() - t1}ms`);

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
