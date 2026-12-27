import type { UIMessage } from "ai";
import { HIGH_VALUE_THRESHOLD } from "@/lib/commerce";

export interface PreviewInfo {
  previewId: string;
  totalAmount: number;
  requiresHighValueConfirmation: boolean;
  messageIndex: number;
}

const APPROVAL_PATTERN =
  /\b(yes|yeah|yep|yup|confirm|confirmed|approve|approved|place|order|proceed|go ahead|looks good|ok|okay|sure|do it|book it|send it)\b/i;

const REJECTION_OR_EDIT_PATTERN =
  /\b(no|nope|don't|do not|cancel|wait|stop|change|swap|replace|remove|instead|make it|different)\b/i;

function parsePreviewPayload(raw: unknown): {
  previewId: string;
  totalAmount: number;
  requiresHighValueConfirmation: boolean;
} | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  if (obj.isError === true) return null;

  // Direct structuredContent or { preview: ... }
  const sc =
    (obj.structuredContent as Record<string, unknown> | undefined) ?? obj;
  if (sc && typeof sc === "object" && "preview" in sc) {
    const p = sc.preview as Record<string, unknown> | undefined;
    if (
      p &&
      typeof p.previewId === "string" &&
      typeof p.totalAmount === "number"
    ) {
      return {
        previewId: p.previewId,
        totalAmount: p.totalAmount,
        requiresHighValueConfirmation: Boolean(
          p.requiresHighValueConfirmation ?? p.totalAmount > HIGH_VALUE_THRESHOLD
        ),
      };
    }
  }

  // MCP CallToolResult content[0].text JSON
  if (Array.isArray(obj.content)) {
    for (const part of obj.content) {
      if (
        part &&
        typeof part === "object" &&
        "text" in part &&
        typeof (part as { text: unknown }).text === "string"
      ) {
        try {
          const parsed = JSON.parse((part as { text: string }).text);
          const nested = parsePreviewPayload(parsed);
          if (nested) return nested;
        } catch {
          // ignore non-JSON text
        }
      }
    }
  }

  return null;
}

export function extractLatestPreviewFromMessages(
  messages: UIMessage[]
): PreviewInfo | null {
  let latest: PreviewInfo | null = null;

  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (msg.role !== "assistant" || !Array.isArray(msg.parts)) continue;

    for (const part of msg.parts) {
      const p = part as Record<string, unknown>;
      const isPreviewTool =
        (p.type === "dynamic-tool" && p.toolName === "preview_order") ||
        p.type === "tool-preview_order";

      if (!isPreviewTool) continue;
      if (p.state !== "output-available") continue;

      const parsed = parsePreviewPayload(p.output);
      if (parsed) {
        latest = {
          ...parsed,
          messageIndex: i,
        };
      }
    }
  }

  return latest;
}

function getUserMessageText(msg: UIMessage): string {
  if (!Array.isArray(msg.parts)) return "";
  return msg.parts
    .filter(
      (p): p is { type: "text"; text: string } =>
        Boolean(p && typeof p === "object" && p.type === "text" && "text" in p)
    )
    .map((p) => p.text)
    .join(" ")
    .trim();
}

export function checkPlaceOrderApproval(
  messages: UIMessage[],
  requestedPreviewId: string,
  requestedConfirmedTotal?: number
): { allowed: true } | { allowed: false; code: string; reason: string; recovery: string } {
  const latestPreview = extractLatestPreviewFromMessages(messages);

  if (!latestPreview) {
    return {
      allowed: false,
      code: "PREVIEW_REQUIRED",
      reason: "No order preview has been shown to the user yet.",
      recovery:
        "Call preview_order first, show the cart preview to the user, and wait for their explicit approval in a later message.",
    };
  }

  if (latestPreview.previewId !== requestedPreviewId) {
    return {
      allowed: false,
      code: "PREVIEW_MISMATCH",
      reason: `Requested previewId (${requestedPreviewId}) does not match the latest preview (${latestPreview.previewId}).`,
      recovery: `Use the latest previewId (${latestPreview.previewId}) after the user approves it.`,
    };
  }

  const subsequentUserMessages = messages
    .slice(latestPreview.messageIndex + 1)
    .filter((m) => m.role === "user")
    .map(getUserMessageText)
    .filter(Boolean);

  if (subsequentUserMessages.length === 0) {
    return {
      allowed: false,
      code: "USER_APPROVAL_REQUIRED",
      reason:
        "place_order is blocked until the user explicitly approves this preview in a later message.",
      recovery:
        "Show the preview summary and total to the user and ask them to confirm before calling place_order.",
    };
  }

  const approvalTurns = subsequentUserMessages.filter(
    (text) =>
      APPROVAL_PATTERN.test(text) && !REJECTION_OR_EDIT_PATTERN.test(text)
  );

  if (approvalTurns.length === 0) {
    return {
      allowed: false,
      code: "USER_APPROVAL_REQUIRED",
      reason:
        "The user's later message did not clearly approve placing this previewed order.",
      recovery:
        "Ask the user to confirm placing the order (or apply their requested edits and call preview_order again).",
    };
  }

  if (latestPreview.totalAmount > HIGH_VALUE_THRESHOLD) {
    const exactTotalStr = String(latestPreview.totalAmount);
    const formattedTotalStr = latestPreview.totalAmount.toLocaleString("en-IN");
    const lastTurn = subsequentUserMessages[subsequentUserMessages.length - 1] ?? "";
    const mentionedExactTotal =
      lastTurn.includes(exactTotalStr) || lastTurn.includes(formattedTotalStr);

    if (approvalTurns.length < 2 && !mentionedExactTotal) {
      return {
        allowed: false,
        code: "HIGH_VALUE_SECOND_CONFIRMATION_REQUIRED",
        reason: `Order total ₹${latestPreview.totalAmount} exceeds ₹${HIGH_VALUE_THRESHOLD} and requires a second explicit confirmation from the user.`,
        recovery: `Ask the user to explicitly confirm the exact total of ₹${latestPreview.totalAmount} in a follow-up message before calling place_order.`,
      };
    }

    if (requestedConfirmedTotal !== latestPreview.totalAmount) {
      return {
        allowed: false,
        code: "HIGH_VALUE_TOTAL_MISMATCH",
        reason: `confirmedTotal must equal the exact preview total ₹${latestPreview.totalAmount}.`,
        recovery: `Pass confirmedTotal: ${latestPreview.totalAmount} to place_order.`,
      };
    }
  }

  return { allowed: true };
}
