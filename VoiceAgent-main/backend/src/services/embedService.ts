import dotenv from "dotenv";
import path from "path";

dotenv.config({
  path: path.resolve(process.cwd(), ".env"),
});

console.log("cwd =", process.cwd());
console.log("OPENAI KEY EXISTS:", !!process.env.OPENAI_API_KEY);

import OpenAI from "openai";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export async function createEmbedding(
  text: string
): Promise<number[]> {

  const response =
    await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: text,
    });

  return response.data[0].embedding;
}