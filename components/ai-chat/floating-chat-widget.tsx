"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Bot } from "lucide-react";
import { sendAiChatMessageAction } from "@/actions/ai-chat";
import { Button } from "@/components/ui/button";
import { ChatWindow } from "./chat-window";
import type { UiChatMessage } from "./chat-message";

const WELCOME_MESSAGE: UiChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "สวัสดีครับ ผมคือ FIXKUB AI Assistant ยินดีช่วยแนะนำวิธีใช้งานระบบจัดการคิวซ่อม FIXKUB.NET สอบถามได้เลยครับ",
};

export function FloatingChatWidget() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<UiChatMessage[]>([WELCOME_MESSAGE]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ซ่อนในหน้าจองคิว/เช็กสถานะของลูกค้าหน้าร้าน และหน้า Super Admin
  if (
    pathname?.startsWith("/shop/") ||
    pathname?.startsWith("/super-admin")
  ) {
    return null;
  }

  const handleSend = async (question: string) => {
    if (isLoading) return;

    setError(null);
    const userMsg: UiChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: question,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setIsLoading(true);

    try {
      const historyPayload = nextMessages
        .filter((m) => m.id !== "welcome")
        .slice(-5, -1)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const res = await sendAiChatMessageAction({
        question,
        history: historyPayload,
      });

      if (!res.success || !res.answer) {
        setError(res.error || "ไม่สามารถรับคำตอบได้ในขณะนี้");
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: res.answer!,
          sources: res.sources,
        },
      ]);
    } catch {
      setError("เกิดข้อผิดพลาดในการเชื่อมต่อ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setIsLoading(false);
    }
  };

  const handleClose = () => {
    setIsOpen(false);
    setError(null);
  };

  return (
    <>
      {isOpen && (
        <ChatWindow
          messages={messages}
          isLoading={isLoading}
          error={error}
          onSend={handleSend}
          onMinimize={() => setIsOpen(false)}
          onClose={handleClose}
        />
      )}

      {/* Floating Toggle Button (อยู่เหนือ Footer และ Cookie Banner) */}
      <div className="fixed bottom-5 right-5 z-40">
        <Button
          type="button"
          size="icon"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label="เปิดผู้ช่วย FIXKUB AI Assistant"
          className="h-12 w-12 rounded-full shadow-lg transition-transform hover:scale-105"
        >
          <Bot className="h-6 w-6" />
        </Button>
      </div>
    </>
  );
}