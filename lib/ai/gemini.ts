//lib/ai/gemini.ts
import "server-only";

import { TaskType } from "@google/generative-ai";
import {
  ChatGoogleGenerativeAI,
  GoogleGenerativeAIEmbeddings,
} from "@langchain/google-genai";

export const EXPECTED_EMBEDDING_DIMENSIONS = 1024;

type GeminiConfig = {
  apiKey: string;
  chatModel: string;
  embeddingModel: string;
  embeddingDimensions: number;
};

let chatClient: ChatGoogleGenerativeAI | undefined;
let queryEmbeddingsClient: GoogleGenerativeAIEmbeddings | undefined;
let documentEmbeddingsClient: GoogleGenerativeAIEmbeddings | undefined;

export function getGeminiConfig(): GeminiConfig {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("Missing required environment variable: GEMINI_API_KEY");
  }

  return {
    apiKey,
    chatModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite",
    embeddingModel:
      process.env.GEMINI_EMBEDDING_MODEL?.trim() ||
      "gemini-embedding-001",
    embeddingDimensions: EXPECTED_EMBEDDING_DIMENSIONS,
  };
}

export function getGeminiChatModel(): ChatGoogleGenerativeAI {
  if (!chatClient) {
    const { apiKey, chatModel } = getGeminiConfig();

    chatClient = new ChatGoogleGenerativeAI({
      apiKey,
      model: chatModel,
      temperature: 0.1,
      maxOutputTokens: 1024,
      maxRetries: 1,
    });
  }

  return chatClient;
}

function getEmbeddingsClient(
  taskType: TaskType
): GoogleGenerativeAIEmbeddings {
  const isQuery = taskType === TaskType.RETRIEVAL_QUERY;

  const cachedClient = isQuery
    ? queryEmbeddingsClient
    : documentEmbeddingsClient;

  if (cachedClient) {
    return cachedClient;
  }

  const { apiKey, embeddingModel, embeddingDimensions } =
    getGeminiConfig();

  const client = new GoogleGenerativeAIEmbeddings({
    apiKey,
    model: embeddingModel,
    taskType,
    outputDimensionality: embeddingDimensions,
    maxRetries: 1,
    maxConcurrency: 3,
  });

  if (isQuery) {
    queryEmbeddingsClient = client;
  } else {
    documentEmbeddingsClient = client;
  }

  return client;
}

function assertValidVector(vector: unknown): number[] {
  if (
    !Array.isArray(vector) ||
    vector.length !== EXPECTED_EMBEDDING_DIMENSIONS ||
    vector.some(
      (value) => typeof value !== "number" || !Number.isFinite(value)
    )
  ) {
    const actualLength = Array.isArray(vector) ? vector.length : 0;

    throw new Error(
      `Invalid embedding vector: expected ${EXPECTED_EMBEDDING_DIMENSIONS} finite dimensions, got ${actualLength}`
    );
  }

  return vector as number[];
}

export async function embedQueryText(text: string): Promise<number[]> {
  if (!text?.trim()) {
    throw new Error("Embedding query text cannot be empty");
  }

  const client = getEmbeddingsClient(TaskType.RETRIEVAL_QUERY);
  const vector = await client.embedQuery(text.trim());

  return assertValidVector(vector);
}

export async function embedDocumentTexts(
  texts: string[]
): Promise<number[][]> {
  if (texts.length === 0) {
    return [];
  }

  if (texts.some((text) => !text?.trim())) {
    throw new Error("Document texts cannot contain empty values");
  }

  const client = getEmbeddingsClient(TaskType.RETRIEVAL_DOCUMENT);
  const vectors = await client.embedDocuments(texts);

  if (vectors.length !== texts.length) {
    throw new Error(
      `Embedding count mismatch: expected ${texts.length}, got ${vectors.length}`
    );
  }

  return vectors.map(assertValidVector);
}
