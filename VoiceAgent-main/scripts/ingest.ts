import dotenv from "dotenv";
dotenv.config();

import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { loadResume } from "../backend/src/services/resumeLoader";
import { loadGithubRepos } from "../backend/src/services/githubLoader";
import { createEmbedding } from "../backend/src/services/embedService";
import { upsertChunks } from "../backend/src/services/pineconeService";
import type { Chunk } from "../shared/src/index";

async function chunkText(text: string) {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1000,
    chunkOverlap: 100,
  });
  return splitter.createDocuments([text]);
}

async function main() {
  const chunks: Chunk[] = [];

  // ── Resume ───────────────────────────────────────────────────────────────
  const resumeText = await loadResume();

  for (const doc of await chunkText(resumeText)) {
    chunks.push({
      text: doc.pageContent,
      source: "resume",
      section: "RESUME",
    });
  }

  // ── GitHub ───────────────────────────────────────────────────────────────
  const repos = await loadGithubRepos("ranveerverma18");

  for (const repo of repos) {
    if (repo.readme) {
      for (const doc of await chunkText(repo.readme)) {
        chunks.push({
          text: doc.pageContent,
          source: "github",
          repo: repo.name,
          section: "README",
        });
      }
    }

    if (repo.contributing) {
      for (const doc of await chunkText(repo.contributing)) {
        chunks.push({
          text: doc.pageContent,
          source: "github",
          repo: repo.name,
          section: "CONTRIBUTING",
        });
      }
    }

    if (repo.commits.length > 0) {
      for (const doc of await chunkText(repo.commits.join("\n"))) {
        chunks.push({
          text: doc.pageContent,
          source: "github",
          repo: repo.name,
          section: "COMMITS",
        });
      }
    }

    for (const file of repo.topFiles) {
      for (const doc of await chunkText(file.content)) {
        chunks.push({
          text: doc.pageContent,
          source: "github",
          repo: repo.name,
          section: `FILE:${file.name}`,
        });
      }
    }
  }

  // ── Embed + Upload ────────────────────────────────────────────────────────
  console.log(`\nTotal chunks: ${chunks.length}`);

  const vectors: { id: string; values: number[]; chunk: Chunk }[] = [];

  for (let i = 0; i < chunks.length; i++) {
    console.log(`Embedding ${i + 1}/${chunks.length}`);

    const embedding = await createEmbedding(chunks[i].text);

    vectors.push({
      id: `chunk-${i}`,
      values: embedding,
      chunk: chunks[i],
    });
  }

  console.log("Uploading to Pinecone...");

  await upsertChunks(vectors);

  console.log(`Uploaded ${vectors.length} vectors`);
}

main().catch(console.error);
