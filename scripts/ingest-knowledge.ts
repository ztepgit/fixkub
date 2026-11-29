// scripts/ingest-knowledge.ts

import fs from "node:fs";
import path from "node:path";

import { upsertKnowledgeDocument } from "../lib/ai/document.service";
import { db } from "../lib/prisma";

function parseMarkdownFile(raw: string, fallbackTitle: string) {
  const frontmatterMatch = raw.match(
    /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/
  );

  let title = fallbackTitle;
  let category = "คู่มือทั่วไป";
  let body = raw;

  if (frontmatterMatch) {
    const metaBlock = frontmatterMatch[1];
    body = frontmatterMatch[2];

    const titleMatch = metaBlock.match(/^title:[ \t]*(.+?)[ \t]*$/m);
    const categoryMatch = metaBlock.match(
      /^category:[ \t]*(.+?)[ \t]*$/m
    );

    if (titleMatch) title = titleMatch[1].trim();
    if (categoryMatch) category = categoryMatch[1].trim();
  }

  const content = body.trim();

  if (!title || !category || !content) {
    throw new Error(
      `Invalid knowledge document: "${fallbackTitle}" (missing title, category, or content)`
    );
  }

  return { title, category, content };
}

async function main() {
  const kbDir = path.join(process.cwd(), "docs", "knowledge-base");

  if (!fs.existsSync(kbDir) || !fs.statSync(kbDir).isDirectory()) {
    throw new Error(`Knowledge base directory not found: ${kbDir}`);
  }

  const files = fs
    .readdirSync(kbDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => entry.name)
    .sort();

  if (files.length === 0) {
    throw new Error("No .md files found in docs/knowledge-base");
  }

  console.log(
    `Found ${files.length} markdown files. Starting ingestion...\n`
  );

  for (const file of files) {
    const filePath = path.join(kbDir, file);
    const raw = fs.readFileSync(filePath, "utf-8");

    const source = `kb/${file}`;
    const fallbackTitle = path.basename(file, ".md");

    const parsed = parseMarkdownFile(raw, fallbackTitle);

    const result = await upsertKnowledgeDocument({
      title: parsed.title,
      category: parsed.category,
      source,
      content: parsed.content,
    });

    console.log(
      `[OK] ${result.source} -> "${result.title}" (${result.chunkCount} chunks)`
    );
  }

  console.log("\nKnowledge base ingestion completed successfully.");
}

main()
  .catch((err: unknown) => {
    console.error(
      "Ingestion failed:",
      err instanceof Error ? err.message : err
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await db.$disconnect();
    } catch (err) {
      console.error("Prisma disconnect failed:", err);
      process.exitCode = 1;
    }
  });
