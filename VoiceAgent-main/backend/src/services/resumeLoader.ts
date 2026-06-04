import fs from "fs";
import pdf from "pdf-parse";
import path from "path";

export async function loadResume(): Promise<string> {
  const resumePath = path.join(
    process.cwd(),
    "data",
    "Ranveer_Verma_Resume.pdf"
  );

  const pdfBuffer = fs.readFileSync(resumePath);

  const parsed = await pdf(pdfBuffer);

  return parsed.text;
}