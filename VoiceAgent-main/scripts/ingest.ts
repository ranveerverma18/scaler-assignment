import dotenv from "dotenv";
import path from "path";
dotenv.config({ path: path.join(__dirname, "../backend/.env") });

import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { loadResume } from "../backend/src/services/resumeLoader";
import { loadGithubRepos } from "../backend/src/services/githubLoader";
import { createEmbedding } from "../backend/src/services/embedService";
import { upsertChunks } from "../backend/src/services/pineconeService";
import type { Chunk } from "../shared/src/index";

function parseResumeIntoSections(resumeText: string) {
  const sections: Record<string, string> = {
    education: "",
    experience: "",
    skills: "",
    projects: "",
  };

  const lines = resumeText.split("\n");
  let currentSection = "";

  for (const line of lines) {
    const lower = line.toLowerCase().trim();
    
    if (lower.includes("education") || lower.includes("academic")) {
      currentSection = "education";
    } else if (lower.includes("experience") || lower.includes("work") || lower.includes("employment")) {
      currentSection = "experience";
    } else if (lower.includes("skill") || lower.includes("technical") || lower.includes("technologies")) {
      currentSection = "skills";
    } else if (lower.includes("project") || lower.includes("portfolio")) {
      currentSection = "projects";
    }

    if (currentSection && line.trim()) {
      sections[currentSection] += line + "\n";
    }
  }

  return sections;
}

async function chunkText(text: string, chunkSize = 400, chunkOverlap = 50) {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize,
    chunkOverlap,
  });
  return splitter.createDocuments([text]);
}

async function main() {
  const chunks: Chunk[] = [];

  // ── Resume ───────────────────────────────────────────────────────────────
  const resumeText = await loadResume();
  
  // Parse resume into sections
  const sections = parseResumeIntoSections(resumeText);

  for (const [sectionType, sectionText] of Object.entries(sections)) {
    if (!sectionText) continue;
    
    for (const doc of await chunkText(sectionText)) {
      chunks.push({
        text: doc.pageContent,
        source: "resume",
        type: sectionType as any,
        section: sectionType.toUpperCase(),
      });
    }
  }

  // ── GitHub ───────────────────────────────────────────────────────────────
  const repos = await loadGithubRepos("kid-ye");

  for (const repo of repos) {
    if (repo.readme) {
      for (const doc of await chunkText(repo.readme)) {
        chunks.push({
          text: doc.pageContent,
          source: "github",
          type: "readme",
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
          type: "readme",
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
          type: "commits",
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
          type: "code",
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

  // Upload in batches of 100 to avoid payload size limits
  const batchSize = 100;
  for (let i = 0; i < vectors.length; i += batchSize) {
    const batch = vectors.slice(i, i + batchSize);
    console.log(`Uploading batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(vectors.length / batchSize)} (${batch.length} vectors)`);
    await upsertChunks(batch);
  }

  console.log(`✅ Uploaded ${vectors.length} vectors`);
}

main().catch(console.error);
