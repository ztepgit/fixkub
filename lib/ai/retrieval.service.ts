
// lib/ai/retrieval.service.ts

import { db } from "@/lib/prisma";
import { embedQueryText } from "./gemini";

export interface RetrievedChunk {
  id: string;
  documentId: string;
  chunkIndex: number;
  content: string;
  documentTitle: string;
  documentCategory: string;
  documentSource: string;
  similarity: number;
}

interface RetrievalOptions {
  topK?: number;
  minSimilarity?: number;
}

const DEFAULT_TOP_K = 4;
const MAX_TOP_K = 8;
const DEFAULT_MIN_SIMILARITY = 0.45;
const MAX_QUERY_LENGTH = 2000;

export async function retrieveRelevantChunks(
  query: string,
  options?: RetrievalOptions
): Promise<RetrievedChunk[]> {
  // 1. Validate query
  if (typeof query !== "string" || !query.trim()) {
    throw new Error("Retrieval query cannot be empty");
  }

  const normalizedQuery = query.trim();

  if (normalizedQuery.length > MAX_QUERY_LENGTH) {
    throw new Error("Retrieval query exceeds maximum allowed length");
  }

  // 2. Validate Top K
  const requestedTopK = options?.topK ?? DEFAULT_TOP_K;

  if (
    !Number.isInteger(requestedTopK) ||
    requestedTopK < 1 ||
    requestedTopK > MAX_TOP_K
  ) {
    throw new Error(`topK must be an integer between 1 and ${MAX_TOP_K}`);
  }

  // 3. Validate Similarity
  const minSimilarity =
    options?.minSimilarity ?? DEFAULT_MIN_SIMILARITY;

  if (
    !Number.isFinite(minSimilarity) ||
    minSimilarity < 0 ||
    minSimilarity > 1
  ) {
    throw new Error("minSimilarity must be between 0 and 1");
  }

  // 4. Generate query embedding
  const queryVector = await embedQueryText(normalizedQuery);

  const vectorLiteral = `[${queryVector.join(",")}]`;

  // 5. Retrieve relevant chunks
  const rows = await db.$queryRaw<RetrievedChunk[]>`
    SELECT
      c."id",
      c."documentId",
      c."chunkIndex",
      c."content",
      d."title" AS "documentTitle",
      d."category" AS "documentCategory",
      d."source" AS "documentSource",
      (1 - (c."embedding" <=> ${vectorLiteral}::vector(1024)))::float8 AS "similarity"
    FROM "AiKnowledgeChunk" c
    INNER JOIN "AiKnowledgeDocument" d
      ON d."id" = c."documentId"
    WHERE c."embedding" IS NOT NULL
      AND (1 - (c."embedding" <=> ${vectorLiteral}::vector(1024))) >= ${minSimilarity}
    ORDER BY c."embedding" <=> ${vectorLiteral}::vector(1024) ASC
    LIMIT ${requestedTopK}
  `;

  return rows;
}
