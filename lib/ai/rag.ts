// lib/ai/rag.ts

import { StringOutputParser } from "@langchain/core/output_parsers";
import { getGeminiChatModel } from "./gemini";
import { fixkubRagPrompt } from "./prompts";
import { retrieveRelevantChunks } from "./retrieval.service";

export interface ChatHistoryTurn {
    role: "user" | "assistant";
    content: string;
}

export interface RagSource {
    title: string;
    category: string;
    source: string;
}

export interface RagAnswerResult {
    answer: string;
    sources: RagSource[];
}

const NO_CONTEXT_FALLBACK_TH =
    "ขออภัยครับ ไม่พบข้อมูลเกี่ยวกับเรื่องนี้ในคู่มือการใช้งาน FIXKUB.NET หากต้องการความช่วยเหลือเพิ่มเติม สามารถติดต่อทีมงานผ่านหน้าติดต่อเรา (Contact Us) ได้เลยครับ";

const MAX_QUESTION_CHARS = 2000;
const MAX_HISTORY_TURNS = 4;
const MAX_HISTORY_CHARS = 300;
const MAX_CONTEXT_CHARS = 4000;
const LLM_TIMEOUT_MS = 60_000;

function formatHistory(history?: ChatHistoryTurn[]): string {
    if (!Array.isArray(history) || history.length === 0) {
        return "ไม่มีประวัติการสนทนาก่อนหน้า";
    }

    return history
        .filter(
            (turn) =>
                turn &&
                (turn.role === "user" || turn.role === "assistant") &&
                typeof turn.content === "string"
        )
        .slice(-MAX_HISTORY_TURNS)
        .map((turn) => {
            const label = turn.role === "user" ? "ผู้ใช้" : "ผู้ช่วย";
            const safeText = turn.content
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, MAX_HISTORY_CHARS);

            return safeText ? `${label}: ${safeText}` : "";
        })
        .filter(Boolean)
        .join("\n") || "ไม่มีประวัติการสนทนาก่อนหน้า";
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;

    return Promise.race([
        promise,
        new Promise<T>((_, reject) => {
            timer = setTimeout(() => {
                reject(new Error("AI_TIMEOUT"));
            }, ms);
        }),
    ]).finally(() => clearTimeout(timer));
}

export async function askFixkubAssistant(params: {
    question: string;
    history?: ChatHistoryTurn[];
}): Promise<RagAnswerResult> {
    // 1. Validate question
    if (typeof params.question !== "string" || !params.question.trim()) {
        throw new Error("Question cannot be empty");
    }

    const question = params.question.trim();

    if (question.length > MAX_QUESTION_CHARS) {
        throw new Error("Question exceeds maximum allowed length");
    }

    // 2. Retrieve relevant chunks
    console.time("[RAG] Retrieval");
    const chunks = await retrieveRelevantChunks(question, {
        topK: 4,
        minSimilarity: 0.45,
    });

    console.timeEnd("[RAG] Retrieval");
    console.log("[RAG] Retrieved chunks:", chunks.length);
    console.log(
        "[RAG] Retrieved details:",
        chunks.map((chunk) => ({
            title: chunk.documentTitle,
            chunkIndex: chunk.chunkIndex,
            similarity: chunk.similarity,
            content: chunk.content.slice(0, 500),
        }))
    );

    // 3. No relevant context
    if (chunks.length === 0) {
        return {
            answer: NO_CONTEXT_FALLBACK_TH,
            sources: [],
        };
    }

    // 4. Build context with character limit
    let combinedContext = "";
    const sourceMap = new Map<string, RagSource>();

    for (const chunk of chunks) {
        const header =
            `[หัวข้อ: ${chunk.documentTitle} | หมวดหมู่: ${chunk.documentCategory}]\n`;

        const remaining = MAX_CONTEXT_CHARS - combinedContext.length;
        const contentBudget = remaining - header.length - 2;

        if (contentBudget <= 0) {
            break;
        }

        const content = chunk.content.slice(0, contentBudget);

        if (!content.trim()) {
            break;
        }

        const block = `${header}${content}\n\n`;
        combinedContext += block;

        if (!sourceMap.has(chunk.documentSource)) {
            sourceMap.set(chunk.documentSource, {
                title: chunk.documentTitle,
                category: chunk.documentCategory,
                source: chunk.documentSource,
            });
        }

        // Stop if this chunk was truncated
        if (content.length < chunk.content.length) {
            break;
        }
    }

    // 5. Prevent LLM call with empty context
    if (!combinedContext.trim()) {
        return {
            answer: NO_CONTEXT_FALLBACK_TH,
            sources: [],
        };
    }

    // 6. Generate answer
    const model = getGeminiChatModel();

    const chain = fixkubRagPrompt
        .pipe(model)
        .pipe(new StringOutputParser());

    console.time("[RAG] Gemini generation");

    const answer = await withTimeout(
        chain.invoke({
            history: formatHistory(params.history),
            context: combinedContext.trim(),
            question,
        }),
        LLM_TIMEOUT_MS
    );

    console.timeEnd("[RAG] Gemini generation");

    return {
        answer: answer.trim() || NO_CONTEXT_FALLBACK_TH,
        sources: Array.from(sourceMap.values()),
    };
}
