import { z } from "zod";

export const chatTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(1000),
});

export const aiChatRequestSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, "กรุณาพิมพ์คำถามอย่างน้อย 2 ตัวอักษร")
    .max(500, "คำถามยาวเกินไป (สูงสุด 500 ตัวอักษร)"),
  history: z.array(chatTurnSchema).max(6).optional().default([]),
});

export const upsertKnowledgeSchema = z.object({
  title: z.string().trim().min(2).max(200),
  content: z.string().trim().min(20).max(50_000),
  category: z.string().trim().min(2).max(100),
  source: z
    .string()
    .trim()
    .min(2)
    .max(150)
    .regex(/^[a-zA-Z0-9._-]+$/, "source ใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข . _ -"),
});

export type AiChatRequestInput = z.infer<typeof aiChatRequestSchema>;
export type UpsertKnowledgeSchemaInput = z.infer<typeof upsertKnowledgeSchema>;