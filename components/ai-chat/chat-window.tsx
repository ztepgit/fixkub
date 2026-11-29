"use client";

import { useEffect, useRef } from "react";
import { Bot, Loader2, Minus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChatInput } from "./chat-input";
import { ChatMessage, type UiChatMessage } from "./chat-message";

interface ChatWindowProps {
  messages: UiChatMessage[];
  isLoading: boolean;
  error: string | null;
  onSend: (question: string) => void;
  onMinimize: () => void;
  onClose: () => void;
}

const SUGGESTED_QUESTIONS = [
  "วิธีสมัครสมาชิกและสร้างร้านค้าทำอย่างไร?",
  "วิธีสร้างคิวซ่อมใหม่ทำอย่างไร?",
  "เปลี่ยนสถานะคิวซ่อมทำอย่างไร?",
  "ดูประวัติการชำระเงินและต่ออายุแพ็กเกจตรงไหน?",
];

export function ChatWindow({
  messages,
  isLoading,
  error,
  onSend,
  onMinimize,
  onClose,
}: ChatWindowProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading, error]);

  return (
    <div
      role="dialog"
      aria-label="FIXKUB AI Assistant"
      className="fixed inset-0 z-50 flex h-[100dvh] w-full flex-col bg-background shadow-2xl sm:inset-auto sm:bottom-20 sm:right-5 sm:h-[520px] sm:w-[380px] sm:rounded-2xl sm:border"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b bg-primary px-4 py-3 text-primary-foreground sm:rounded-t-2xl">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-foreground/15">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold leading-none">
              FIXKUB AI Assistant
            </h2>
            <p className="mt-1 text-[11px] text-primary-foreground/80">
              ผู้ช่วยแนะนำการใช้งานระบบ
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onMinimize}
            aria-label="ย่อหน้าต่างแชต"
            className="h-8 w-8 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
          >
            <Minus className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="ปิดหน้าต่างแชต"
            className="h-8 w-8 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Message List */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {messages.map((msg) => (
          <ChatMessage key={msg.id} message={msg} />
        ))}

        {/* Suggested Questions (แสดงตอนเริ่มต้นสนทนา) */}
        {messages.length === 1 && !isLoading && (
          <div className="space-y-1.5 pt-1">
            <p className="text-xs font-medium text-muted-foreground">
              คำถามแนะนำ:
            </p>
            <div className="flex flex-col gap-1.5">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSend(q)}
                  className="rounded-xl border bg-background px-3 py-2 text-left text-xs text-foreground transition-colors hover:bg-muted"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <span>กำลังค้นหาข้อมูลและเรียบเรียงคำตอบ...</span>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <ChatInput disabled={isLoading} onSend={onSend} />
    </div>
  );
}