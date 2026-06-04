import { createEmbedding }
from "../backend/src/services/embedService";

async function main() {

  const embedding =
    await createEmbedding(
      "Ranveer Verma is a Data Engineering student."
    );

  console.log(
    "Embedding length:",
    embedding.length
  );

  console.log(
    embedding.slice(0, 10)
  );
}

main().catch(console.error);