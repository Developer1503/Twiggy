"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import SpecularButton from "./SpecularButton";
import {
  DefaultChatTransport,
  getToolOrDynamicToolName,
  isDynamicToolUIPart,
  isTextUIPart,
  isToolUIPart,
  type UIMessage,
} from "ai";
import type { UserProfile } from "./types";

function parseToolPayload(output: unknown): Record<string, unknown> | null {
  if (!output || typeof output !== "object") return null;
  const obj = output as Record<string, unknown>;
  if (obj.structuredContent && typeof obj.structuredContent === "object") {
    return obj.structuredContent as Record<string, unknown>;
  }
  if (Array.isArray(obj.content)) {
    for (const item of obj.content) {
      if (
        item &&
        typeof item === "object" &&
        "text" in item &&
        typeof (item as { text: unknown }).text === "string"
      ) {
        try {
          return JSON.parse((item as { text: string }).text) as Record<
            string,
            unknown
          >;
        } catch {
          // ignore non-json
        }
      }
    }
  }
  return obj;
}

function InlineToolCards({
  toolName,
  output,
  onQuickSend,
}: {
  toolName: string;
  output: unknown;
  onQuickSend: (text: string) => void;
}) {
  const data = parseToolPayload(output);
  if (!data) return null;

  if (toolName === "search_restaurants" && Array.isArray(data.restaurants)) {
    const list = data.restaurants.slice(0, 4) as Array<{
      id: string;
      name: string;
      cuisine: string;
      rating: number;
      etaMinutes: number;
      minDishPrice: number;
    }>;
    if (list.length === 0) return null;
    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
          gap: 8,
          marginTop: 8,
        }}
      >
        {list.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => onQuickSend(`Show me the menu for ${r.name} (${r.id})`)}
            style={{
              textAlign: "left",
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--surface)",
              border: "1px solid var(--border)",
              color: "var(--text)",
              fontSize: 12,
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: 2 }}>{r.name}</div>
            <div style={{ color: "var(--muted)" }}>
              {r.cuisine} · ★ {r.rating.toFixed(1)}
            </div>
            <div style={{ color: "var(--accent)", marginTop: 4, fontWeight: 600 }}>
              ~{r.etaMinutes}m · From ₹{r.minDishPrice}
            </div>
          </button>
        ))}
      </div>
    );
  }

  if (toolName === "get_menu" && Array.isArray(data.dishes)) {
    const list = data.dishes.slice(0, 4) as Array<{
      id: string;
      name: string;
      price: number;
      vegType: string;
      spiceLevel: number;
    }>;
    if (list.length === 0) return null;
    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
          gap: 8,
          marginTop: 8,
        }}
      >
        {list.map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => onQuickSend(`Add ${d.name} (${d.id}) to my cart`)}
            style={{
              textAlign: "left",
              padding: "10px 12px",
              borderRadius: 10,
              background: "var(--surface)",
              border: "1px solid var(--border)",
              color: "var(--text)",
              fontSize: 12,
            }}
          >
            <div style={{ fontWeight: 700 }}>{d.name}</div>
            <div style={{ color: "var(--muted)", marginTop: 2 }}>
              {d.vegType.toUpperCase()} · Spice {d.spiceLevel}/5
            </div>
            <div style={{ color: "var(--accent)", marginTop: 4, fontWeight: 600 }}>
              ₹{d.price} · + Add
            </div>
          </button>
        ))}
      </div>
    );
  }

  if (toolName === "preview_order" && data.preview && typeof data.preview === "object") {
    const p = data.preview as {
      previewId: string;
      totalAmount: number;
      deliveryAddress: string;
      estimatedMinutes: number;
      requiresHighValueConfirmation: boolean;
      restaurant?: { name: string };
    };
    return (
      <div
        style={{
          marginTop: 8,
          padding: "10px 12px",
          borderRadius: 10,
          background: "var(--accent-soft)",
          border: "1px solid var(--accent)",
          fontSize: 12,
        }}
      >
        <div style={{ fontWeight: 700, color: "#fff" }}>
          Preview: {p.restaurant?.name ?? "Order"} · ₹{p.totalAmount}
        </div>
        <div style={{ color: "var(--text-secondary)", marginTop: 2 }}>
          ETA ~{p.estimatedMinutes}m · {p.deliveryAddress}
        </div>
        <SpecularButton
          type="button"
          size="sm"
          tint="#f97316"
          tintOpacity={0.24}
          lineColor="#fb923c"
          baseColor="#c2410c"
          onClick={() =>
            onQuickSend(
              p.requiresHighValueConfirmation
                ? `Yes, I confirm the exact total of ₹${p.totalAmount}. Place the order.`
                : "Yes, confirm and place this order."
            )
          }
          style={{ marginTop: 8 }}
        >
          {p.requiresHighValueConfirmation
            ? `Confirm Exact Total ₹${p.totalAmount}`
            : `Approve & Place ₹${p.totalAmount}`}
        </SpecularButton>
      </div>
    );
  }

  return null;
}

export function GenieChat({
  token,
  user,
  queuedPrompt,
  onClearQueuedPrompt,
  onTurnFinished,
}: {
  token: string;
  user: UserProfile;
  queuedPrompt: string | null;
  onClearQueuedPrompt: () => void;
  onTurnFinished: () => void;
}) {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        headers: { Authorization: `Bearer ${token}` },
      }),
    [token]
  );

  const { messages, sendMessage, status, error, clearError } = useChat({
    transport,
    onFinish: () => {
      onTurnFinished();
    },
  });

  const isBusy = status === "submitted" || status === "streaming";

  useEffect(() => {
    if (queuedPrompt && !isBusy) {
      sendMessage({ text: queuedPrompt });
      onClearQueuedPrompt();
    }
  }, [queuedPrompt, isBusy, sendMessage, onClearQueuedPrompt]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isBusy]);

  const suggestedPrompts = useMemo(() => {
    const budgetCap = user.defaultBudget ?? 350;
    return [
      `Order something spicy under ₹${budgetCap} that arrives in 30 minutes`,
      `Show top-rated ${user.diet === "jain" ? "Jain" : "South Indian"} places in ${user.city}`,
      "Make it two",
      "What's in my cart right now?",
    ];
  }, [user.city, user.defaultBudget, user.diet]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isBusy) return;
    setInput("");
    sendMessage({ text: trimmed });
  };

  const quickSend = (text: string) => {
    if (isBusy) return;
    sendMessage({ text });
  };

  return (
    <section
      className="tg-card"
      style={{
        display: "flex",
        flexDirection: "column",
        height: "76vh",
        minHeight: 520,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "14px 18px",
          borderBottom: "1px solid var(--border)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div>
          <strong style={{ fontSize: 16 }}>Genie Assistant</strong>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            Powered by Gemini + MCP (`/mcp`) · Diet: {user.diet}
            {user.allergens.length > 0 ? ` · Avoiding ${user.allergens.join(", ")}` : ""}
          </div>
        </div>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            padding: "4px 10px",
            borderRadius: 999,
            background: isBusy ? "var(--warn-soft)" : "var(--success-soft)",
            color: isBusy ? "var(--warn)" : "var(--success)",
          }}
        >
          {isBusy ? "Thinking..." : "Ready"}
        </span>
      </div>

      <div
        ref={scrollRef}
        style={{
          flex: 1,
          overflowY: "auto",
          padding: 18,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        {messages.length === 0 && (
          <div
            style={{
              margin: "auto 0",
              textAlign: "center",
              padding: "24px 16px",
            }}
          >
            <div
              style={{
                width: 48,
                height: 48,
                margin: "0 auto 12px",
                borderRadius: 14,
                background: "var(--accent-soft)",
                border: "1px solid var(--accent)",
                display: "grid",
                placeItems: "center",
                fontSize: 22,
              }}
            >
              ✦
            </div>
            <h3 style={{ margin: "0 0 6px", fontSize: 18 }}>
              What are you craving in {user.city}?
            </h3>
            <p style={{ margin: "0 0 18px", color: "var(--muted)", fontSize: 14 }}>
              Genie checks your diet, allergens, ETA, and budget before previewing any order.
            </p>
            <div className="tg-chip-wrap" style={{ justifyContent: "center" }}>
              {suggestedPrompts.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => quickSend(p)}
                  className="tg-chip"
                  style={{ padding: "8px 14px", fontSize: 13 }}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m: UIMessage) => {
          const isUser = m.role === "user";
          return (
            <div
              key={m.id}
              style={{
                alignSelf: isUser ? "flex-end" : "flex-start",
                maxWidth: isUser ? "80%" : "92%",
                background: isUser
                  ? "linear-gradient(135deg, #f97316, #ea580c)"
                  : "var(--surface-2)",
                color: "#fff",
                padding: "12px 15px",
                borderRadius: isUser ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
                border: isUser ? "none" : "1px solid var(--border)",
                fontSize: 14,
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  opacity: 0.75,
                  marginBottom: 4,
                  fontWeight: 600,
                }}
              >
                {isUser ? "You" : "Twiggy Genie"}
              </div>

              {m.parts.map((part, idx) => {
                if (isTextUIPart(part)) {
                  return (
                    <div key={idx} style={{ whiteSpace: "pre-wrap" }}>
                      {part.text}
                    </div>
                  );
                }

                if (isToolUIPart(part) || isDynamicToolUIPart(part)) {
                  const toolName = getToolOrDynamicToolName(part);
                  const p = part as Record<string, unknown>;
                  const state = String(p.state ?? "");
                  const hasOutput = state === "output-available";
                  const hasError = state === "output-error";

                  return (
                    <div key={idx} style={{ marginTop: 8 }}>
                      {hasOutput && (
                        <InlineToolCards
                          toolName={toolName}
                          output={p.output}
                          onQuickSend={quickSend}
                        />
                      )}
                      <details
                        style={{
                          marginTop: 6,
                          padding: "6px 10px",
                          background: "rgba(0,0,0,0.28)",
                          borderRadius: 8,
                          border: "1px solid var(--border)",
                          fontSize: 12,
                        }}
                      >
                        <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                          MCP: <code>{toolName}</code>{" "}
                          <span
                            style={{
                              color: hasError
                                ? "var(--danger)"
                                : hasOutput
                                ? "var(--success)"
                                : "var(--warn)",
                            }}
                          >
                            [{state}]
                          </span>
                        </summary>
                        {p.input !== undefined && (
                          <pre style={{ margin: "6px 0 0", overflowX: "auto", fontSize: 11 }}>
                            Input: {JSON.stringify(p.input, null, 2)}
                          </pre>
                        )}
                        {p.output !== undefined && (
                          <pre
                            style={{
                              margin: "6px 0 0",
                              overflowX: "auto",
                              fontSize: 11,
                              maxHeight: 180,
                            }}
                          >
                            Output: {JSON.stringify(p.output, null, 2)}
                          </pre>
                        )}
                        {p.errorText !== undefined && (
                          <div style={{ color: "var(--danger)", marginTop: 4 }}>
                            {String(p.errorText)}
                          </div>
                        )}
                      </details>
                    </div>
                  );
                }
                return null;
              })}
            </div>
          );
        })}

        {error && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              background: "var(--danger-soft)",
              border: "1px solid var(--danger)",
              fontSize: 13,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span>Chat error: {error.message}</span>
            <button
              type="button"
              onClick={() => clearError()}
              style={{ background: "transparent", border: "none", color: "#fff" }}
            >
              ✕
            </button>
          </div>
        )}
      </div>

      <form
        onSubmit={handleSend}
        style={{
          display: "flex",
          gap: 10,
          padding: 14,
          borderTop: "1px solid var(--border)",
          background: "var(--bg-elevated)",
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            isBusy ? "Genie is checking restaurants..." : "Ask Genie to find food, edit cart, or track orders..."
          }
          disabled={isBusy}
          style={{ flex: 1 }}
        />
        <SpecularButton
          type="submit"
          size="md"
          disabled={isBusy || !input.trim()}
          tint="#f97316"
          tintOpacity={0.24}
          lineColor="#fb923c"
          baseColor="#c2410c"
        >
          {isBusy ? "..." : "Send"}
        </SpecularButton>
      </form>
    </section>
  );
}
