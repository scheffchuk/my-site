import { readFile } from "node:fs/promises";
import path from "node:path";
import { getPrototypeBySlug } from "./prototypes";

function stripLeadingH1(markdown: string): string {
  return markdown.replace(/^\uFEFF?# [^\r\n]+(?:\r?\n)+/, "");
}

export async function getPrototypeHowItWorks(
  slug: string,
): Promise<string | null> {
  const prototype = getPrototypeBySlug(slug);
  if (!prototype) {
    return null;
  }

  const filePath = path.join(
    process.cwd(),
    "src",
    "prototypes",
    prototype.slug,
    "HOW_IT_WORKS.md",
  );

  try {
    const raw = await readFile(filePath, "utf8");
    return stripLeadingH1(raw);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}
