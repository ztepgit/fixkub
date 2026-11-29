// lib/ai/document.service.ts

import { randomUUID } from "node:crypto";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { db } from "@/lib/prisma";
import {
  embedDocumentTexts,
  EXPECTED_EMBEDDING_DIMENSIONS,
} from "./gemini";

export interface UpsertKnowledgeInput {
  title: string;
  content: string;
  category: string;
  source: string;
}

const MAX_CONTENT_CHARS = 100_000;
const MAX_CHUNKS = 150;

const textSplitter = new RecursiveCharacterTextSplitter({
  chunkSize: 850,
  chunkOverlap: 120,
  separators: ["\n## ", "\n### ", "\n\n", "\n", " ", ""],
});

export async function upsertKnowledgeDocument(
  input: UpsertKnowledgeInput
) {
  // 1. Validate input
  if (
    !input ||
    typeof input.title !== "string" ||
    typeof input.content !== "string" ||
    typeof input.category !== "string" ||
    typeof input.source !== "string"
  ) {
    throw new Error("Invalid knowledge document input");
  }

  const title = input.title.trim();
  const content = input.content.trim();
  const category = input.category.trim();
  const source = input.source.trim();

  if (!title || !content || !category || !source) {
    throw new Error(
      "กรุณาระบุ title, content, category และ source ให้ครบถ้วน"
    );
  }

  if (title.length > 200 || category.length > 100 || source.length > 500) {
    throw new Error("Knowledge document metadata exceeds maximum length");
  }

  if (content.length > MAX_CONTENT_CHARS) {
    throw new Error(
      `Document content exceeds maximum length of ${MAX_CONTENT_CHARS} characters`
    );
  }

  // 2. Split document into chunks
  const rawChunks = await textSplitter.splitText(content);

  const chunks = rawChunks
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0);

  if (chunks.length === 0) {
    throw new Error(`ไม่สามารถแบ่งเนื้อหาเอกสารได้: ${source}`);
  }

  if (chunks.length > MAX_CHUNKS) {
    throw new Error(
      `Document exceeds maximum allowed chunks (${MAX_CHUNKS})`
    );
  }

  // 3. Generate embeddings before transaction
  const embeddings = await embedDocumentTexts(chunks);

  if (embeddings.length !== chunks.length) {
    throw new Error(
      `Embedding count mismatch: expected ${chunks.length}, got ${embeddings.length}`
    );
  }

  for (const vector of embeddings) {
    if (
      vector.length !== EXPECTED_EMBEDDING_DIMENSIONS ||
      vector.some((value) => !Number.isFinite(value))
    ) {
      throw new Error("Invalid embedding vector");
    }
  }

  // 4. Save document and replace chunks atomically
  return db.$transaction(async (tx) => {
    const doc = await tx.aiKnowledgeDocument.upsert({
      where: { source },
      update: {
        title,
        content,
        category,
      },
      create: {
        title,
        content,
        category,
        source,
      },
    });

    // Remove old chunks
    await tx.aiKnowledgeChunk.deleteMany({
      where: { documentId: doc.id },
    });

    // Insert new chunks
    for (let i = 0; i < chunks.length; i++) {
      const chunkId = randomUUID();
      const vectorLiteral = `[${embeddings[i].join(",")}]`;

      await tx.$executeRaw`
        INSERT INTO "AiKnowledgeChunk"
          ("id", "documentId", "chunkIndex", "content", "embedding", "createdAt")
        VALUES
          (${chunkId}, ${doc.id}, ${i}, ${chunks[i]},
           ${vectorLiteral}::vector(1024), NOW())
      `;
    }

    return {
      documentId: doc.id,
      title: doc.title,
      source: doc.source,
      chunkCount: chunks.length,
    };
  });
}

export async function deleteKnowledgeDocument(source: string) {
  if (typeof source !== "string" || !source.trim()) {
    throw new Error("กรุณาระบุ source ของเอกสารที่ต้องการลบ");
  }

  const normalizedSource = source.trim();

  return db.$transaction(async (tx) => {
    const doc = await tx.aiKnowledgeDocument.findUnique({
      where: { source: normalizedSource },
      select: { id: true },
    });

    if (!doc) {
      return {
        deleted: false,
        source: normalizedSource,
      };
    }

    await tx.aiKnowledgeChunk.deleteMany({
      where: { documentId: doc.id },
    });

    const result = await tx.aiKnowledgeDocument.deleteMany({
      where: { id: doc.id },
    });

    return {
      deleted: result.count > 0,
      source: normalizedSource,
    };
  });
}
