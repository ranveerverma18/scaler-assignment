import dotenv from "dotenv";
import path from "path";
dotenv.config({ path: path.join(__dirname, "../backend/.env") });

import { index } from "../backend/src/services/pineconeService";

async function viewEmbeddings() {
  const stats = await index().describeIndexStats();
  
  console.log("\n📊 Index Statistics:");
  console.log(`Total vectors: ${stats.totalRecordCount}`);
  console.log(`Dimensions: ${stats.dimension}`);
  console.log(`Namespaces:`, stats.namespaces);

  // Sample query to see actual data
  const sampleResults = await index().query({
    vector: new Array(1536).fill(0), // dummy vector
    topK: 10,
    includeMetadata: true,
  });

  console.log("\n📄 Sample Vectors:");
  sampleResults.matches?.forEach((match, i) => {
    console.log(`\n${i + 1}. ID: ${match.id}`);
    console.log(`   Score: ${match.score}`);
    console.log(`   Type: ${match.metadata?.type}`);
    console.log(`   Source: ${match.metadata?.source}`);
    console.log(`   Section: ${match.metadata?.section}`);
    console.log(`   Text: ${String(match.metadata?.text).substring(0, 100)}...`);
  });
}

viewEmbeddings().catch(console.error);
