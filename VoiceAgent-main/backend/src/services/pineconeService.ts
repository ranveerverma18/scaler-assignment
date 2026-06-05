import { Pinecone } from "@pinecone-database/pinecone";
import type { Chunk } from "../../../shared/src";

let _index: ReturnType<Pinecone["index"]> | null = null;

function getIndex() {
  if (!_index) {
    const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY! });
    _index = pinecone.index(process.env.PINECONE_INDEX_NAME!);
  }
  return _index;
}

export { getIndex as index };

export async function upsertChunks(
  vectors: {
    id: string;
    values: number[];
    chunk: Chunk;
  }[]
) {
  await getIndex().upsert({
    records: vectors.map(v => ({
      id: v.id,
      values: v.values,
      metadata: {
        text: v.chunk.text,
        source: v.chunk.source,
        type: v.chunk.type,
        repo: v.chunk.repo ?? "",
        section: v.chunk.section ?? "",
      },
    })),
  });
}
