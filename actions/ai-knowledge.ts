"use server";

import { z } from "zod";
import {
  deleteKnowledgeDocument,
  upsertKnowledgeDocument,
} from "@/lib/ai/document.service";
import { createClient } from "@/lib/supabase/server";
import {
  upsertKnowledgeSchema,
  type UpsertKnowledgeSchemaInput,
} from "@/lib/validations/ai-chat";

async function verifySuperAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  const superAdminEmail = process.env.SUPER_ADMIN_EMAIL?.trim();

  if (error || !user?.email || !superAdminEmail || user.email !== superAdminEmail) {
    throw new Error("Forbidden: เฉพาะ Super Admin เท่านั้นที่จัดการ Knowledge Base ได้");
  }

  return user.email;
}

export async function upsertKnowledgeAction(input: UpsertKnowledgeSchemaInput) {
  try {
    await verifySuperAdmin();
    const validated = upsertKnowledgeSchema.parse(input);
    const result = await upsertKnowledgeDocument(validated);

    return { success: true, data: result };
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues[0]?.message || "ข้อมูลเอกสารไม่ถูกต้อง",
      };
    }
    const message = error instanceof Error ? error.message : "เกิดข้อผิดพลาดในการบันทึกเอกสาร";
    return { success: false, error: message };
  }
}

export async function deleteKnowledgeAction(source: string) {
  try {
    await verifySuperAdmin();
    const result = await deleteKnowledgeDocument(source);
    return { success: true, data: result };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "เกิดข้อผิดพลาดในการลบเอกสาร";
    return { success: false, error: message };
  }
}