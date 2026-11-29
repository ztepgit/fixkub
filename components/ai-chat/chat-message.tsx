"use client";

import { Bot, FileText, User } from "lucide-react";
import type { RagSource } from "@/lib/ai/rag";
import { cn } from "@/lib/utils";

export interface UiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: RagSource[];
}

export function ChatMessage({ message }: { message: UiChatMessage }) {
  const isUser = message.role === "user";

  return (
    <div
      className={cn(
        "flex w-full gap-2.5",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      {!isUser && (
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Bot className="h-4 w-4" />
        </div>
      )}

      <div
        className={cn(
          "max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-xs",
          isUser
            ? "rounded-br-sm bg-primary text-primary-foreground"
            : "rounded-bl-sm border bg-muted/60 text-foreground"
        )}
      >
        <div className="whitespace-pre-wrap break-words">{message.content}</div>

        {!isUser && message.sources && message.sources.length > 0 && (
          <div className="mt-2 border-t border-border/60 pt-2">
            <p className="mb-1 text-[11px] font-medium text-muted-foreground">
              แหล่งอ้างอิงจากคู่มือ:
            </p>
            <div className="flex flex-wrap gap-1">
              {message.sources.map((src) => (
                <span
                  key={src.source}
                  className="inline-flex items-center gap-1 rounded-md bg-background px-1.5 py-0.5 text-[11px] text-muted-foreground ring-1 ring-border"
                >
                  <FileText className="h-3 w-3 shrink-0" />
                  <span className="truncate max-w-[180px]">{src.title}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {isUser && (
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground">
          <User className="h-4 w-4" />
        </div>
      )}
    </div>
  );
}