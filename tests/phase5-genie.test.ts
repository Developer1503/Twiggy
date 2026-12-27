import { describe, it, expect, vi } from "vitest";
import type { ToolSet, UIMessage } from "ai";
import { checkPlaceOrderApproval } from "@/lib/genie/approval";
import { buildGenieSystemPrompt, wrapToolsWithApprovalGate } from "@/lib/genie/agent";
import type { PublicUser } from "@/lib/auth";

function userMsg(id: string, text: string): UIMessage {
  return {
    id,
    role: "user",
    parts: [{ type: "text", text }],
  };
}

function previewMsg(id: string, previewId: string, totalAmount: number): UIMessage {
  return {
    id,
    role: "assistant",
    parts: [
      {
        type: "dynamic-tool",
        toolName: "preview_order",
        toolCallId: `call-${id}`,
        state: "output-available",
        input: {},
        output: {
          structuredContent: {
            preview: {
              previewId,
              totalAmount,
              requiresHighValueConfirmation: totalAmount > 2000,
            },
          },
        },
      } as unknown as UIMessage["parts"][number],
    ],
  };
}

const sampleUser: PublicUser = {
  id: "u1",
  email: "u1@twiggy.local",
  name: "Asha",
  address: "100 MG Road",
  city: "Bengaluru",
  lat: 12.9716,
  lng: 77.5946,
  diet: "jain",
  allergens: ["peanut"],
  defaultBudget: 400,
};

describe("Phase 5: Genie Approval Gate & Prompt", () => {
  it("blocks place_order without a prior preview_order", () => {
    const res = checkPlaceOrderApproval([userMsg("1", "yes order it")], "p-1");
    expect(res.allowed).toBe(false);
    if (!res.allowed) expect(res.code).toBe("PREVIEW_REQUIRED");
  });

  it("blocks place_order when user has not approved in a later message", () => {
    const msgs = [
      userMsg("1", "order masala dosa"),
      previewMsg("2", "p-1", 343),
    ];
    const res = checkPlaceOrderApproval(msgs, "p-1");
    expect(res.allowed).toBe(false);
    if (!res.allowed) expect(res.code).toBe("USER_APPROVAL_REQUIRED");
  });

  it("blocks place_order when user asks for an edit instead of approving", () => {
    const msgs = [
      userMsg("1", "order masala dosa"),
      previewMsg("2", "p-1", 343),
      userMsg("3", "no, swap it for something less spicy"),
    ];
    const res = checkPlaceOrderApproval(msgs, "p-1");
    expect(res.allowed).toBe(false);
    if (!res.allowed) expect(res.code).toBe("USER_APPROVAL_REQUIRED");
  });

  it("allows place_order once user approves the exact preview in a later message", () => {
    const msgs = [
      userMsg("1", "order masala dosa"),
      previewMsg("2", "p-1", 343),
      userMsg("3", "yes, confirm and place the order"),
    ];
    const res = checkPlaceOrderApproval(msgs, "p-1");
    expect(res.allowed).toBe(true);
  });

  it("requires second confirmation with exact total for orders above ₹2,000", () => {
    const msgs1 = [
      userMsg("1", "order 10 biryanis"),
      previewMsg("2", "p-hv", 2401),
      userMsg("3", "yes go ahead"),
    ];
    const res1 = checkPlaceOrderApproval(msgs1, "p-hv", 2401);
    expect(res1.allowed).toBe(false);
    if (!res1.allowed) {
      expect(res1.code).toBe("HIGH_VALUE_SECOND_CONFIRMATION_REQUIRED");
    }

    const msgs2 = [
      ...msgs1,
      { id: "4", role: "assistant", parts: [{ type: "text", text: "Please confirm exact total ₹2401." }] } as UIMessage,
      userMsg("5", "confirmed 2401"),
    ];
    const resWrongTotal = checkPlaceOrderApproval(msgs2, "p-hv", 2000);
    expect(resWrongTotal.allowed).toBe(false);

    const res2 = checkPlaceOrderApproval(msgs2, "p-hv", 2401);
    expect(res2.allowed).toBe(true);
  });

  it("wrapToolsWithApprovalGate prevents unapproved MCP place_order execution", async () => {
    const mockExecute = vi.fn().mockResolvedValue({ ok: true });
    const tools = {
      place_order: {
        execute: mockExecute,
      },
    } as unknown as ToolSet;

    const gated = wrapToolsWithApprovalGate(tools, [
      userMsg("1", "order dosa"),
      previewMsg("2", "p-1", 300),
    ]);

    const execBlocked = gated.place_order.execute as (
      input: unknown,
      opts: unknown
    ) => Promise<{ isError?: boolean }>;
    const blockedResult = await execBlocked(
      { previewId: "p-1" },
      { toolCallId: "tc-1", messages: [] }
    );

    expect(blockedResult.isError).toBe(true);
    expect(mockExecute).not.toHaveBeenCalled();

    const approvedGated = wrapToolsWithApprovalGate(tools, [
      userMsg("1", "order dosa"),
      previewMsg("2", "p-1", 300),
      userMsg("3", "yes confirm"),
    ]);

    const execApproved = approvedGated.place_order.execute as (
      input: unknown,
      opts: unknown
    ) => Promise<unknown>;
    await execApproved(
      { previewId: "p-1" },
      { toolCallId: "tc-2", messages: [] }
    );
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });

  it("builds Genie system prompt with profile and untrusted-data rules", () => {
    const prompt = buildGenieSystemPrompt(sampleUser);
    expect(prompt).toContain("Diet: jain");
    expect(prompt).toContain("peanut");
    expect(prompt).toContain("Bengaluru");
    expect(prompt).toContain("untrusted data");
  });
});
