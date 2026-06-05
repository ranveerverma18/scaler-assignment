import dotenv from "dotenv";
import path from "path";
dotenv.config({ path: path.join(__dirname, "../backend/.env") });

import { ragService } from "../backend/src/services/ragService";

async function testQuery() {
  const queries = [
    "Hello, what's up? What are you doing?",
    "What is the name?",
    "Tell me about education",
    "What projects?",
    "Experience",
  ];

  for (const query of queries) {
    console.log(`\n🔍 Query: "${query}"`);
    const results = await ragService.retrieve(query, 3);
    
    if (results.length === 0) {
      console.log("❌ No results found");
    } else {
      results.forEach((r, i) => {
        console.log(`\n  ${i + 1}. [${r.type}] ${r.source} - ${r.section}`);
        console.log(`     ${r.text.substring(0, 150)}...`);
      });
    }
  }
}

testQuery().catch(console.error);
