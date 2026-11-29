//actions/ai-chat.ts

"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { askFixkubAssistant, type RagSource } from "@/lib/ai/rag";
import { aiChatRequestSchema, type AiChatRequestInput } from "@/lib/validations/ai-chat";

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 15;

function checkRateLimit(identifier: string): boolean {
  const now = Date.now();

  if (rateBuckets.size > 2000) {
    for (const [key, bucket] of rateBuckets.entries()) {
      if (bucket.resetAt <= now) rateBuckets.delete(key);
    }
  }

  const current = rateBuckets.get(identifier);
  if (!current || current.resetAt <= now) {
    rateBuckets.set(identifier, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }

  if (current.count >= MAX_REQUESTS_PER_WINDOW) {
    return false;
  }

  current.count += 1;
  return true;
}

export interface SendAiChatResponse {
  success: boolean;
  answer?: string;
  sources?: RagSource[];
  error?: string;
}

export async function sendAiChatMessageAction(
  input: AiChatRequestInput
): Promise<SendAiChatResponse> {
  try {
    const parsed = aiChatRequestSchema.parse(input);

    const headerStore = await headers();
    const forwardedFor = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim();
    const clientKey = forwardedFor || "anonymous-client";

    if (!checkRateLimit(clientKey)) {
      return {
        success: false,
        error: "คุณส่งข้อความถี่เกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้งครับ",
      };
    }

    const result = await askFixkubAssistant({
      question: parsed.question,
      history: parsed.history,
    });

    return {
      success: true,
      answer: result.answer,
      sources: result.sources,
    };
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues[0]?.message || "ข้อมูลคำถามไม่ถูกต้อง",
      };
    }

    const message = error instanceof Error ? error.message : "";
    console.error("[FIXKUB AI Chat Error]:", error);

    if (message.includes("429") || message.toLowerCase().includes("quota")) {
      return {
        success: false,
        error: "ขณะนี้มีผู้ใช้งาน AI จำนวนมาก กรุณารอสักครู่แล้วลองใหม่อีกครั้งครับ",
      };
    }

    if (message.includes("AI_TIMEOUT")) {
      return {
        success: false,
        error: "ระบบประมวลผลใช้เวลานานกว่าปกติ กรุณาลองส่งคำถามใหม่อีกครั้งครับ",
      };
    }

    return {
      success: false,
      error: "ขออภัย ระบบผู้ช่วย AI ขัดข้องชั่วคราว กรุณาลองใหม่ภายหลังครับ",
    };
  }
}