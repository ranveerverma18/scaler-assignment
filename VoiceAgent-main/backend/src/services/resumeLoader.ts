import fs from "fs";
import pdf from "pdf-parse";
import path from "path";

export async function loadResume(): Promise<string> {
  const resumePath = path.join(
    process.cwd(),
    "data",
    "Yash_Gupta_Linkedin.pdf"
  );

  const pdfBuffer = fs.readFileSync(resumePath);

  const parsed = await pdf(pdfBuffer);

  return parsed.text;
}