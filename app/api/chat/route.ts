import { NextRequest, NextResponse } from "next/server";
import {
  convertToModelMessages,
  stepCountIs,
  streamText,
  type ToolSet,
  type UIMessage,
} from "ai";
import { google } from "@ai-sdk/google";
import { createMCPClient } from "@ai-sdk/mcp";
import { requireUser } from "@/lib/auth";
import { handleApiError } from "@/lib/http";
import { buildGenieSystemPrompt, wrapToolsWithApprovalGate } from "@/lib/genie/agent";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  let mcpClient: Awaited<ReturnType<typeof createMCPClient>> | null = null;

  try {
    const authHeader = req.headers.get("authorization");
    const user = await requireUser(authHeader);

    const body = (await req.json()) as { messages?: UIMessage[] };
    const messages = body.messages ?? [];
    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { error: { code: "INVALID_INPUT", message: "messages array is required." } },
        { status: 400 }
      );
    }

    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      req.nextUrl.origin;
    const mcpUrl = `${origin}/mcp`;

    mcpClient = await createMCPClient({
      transport: {
        type: "http",
        url: mcpUrl,
        headers: {
          Authorization: authHeader ?? "",
        },
      },
    });

    const rawTools = (await mcpClient.tools()) as ToolSet;
    const gatedTools = wrapToolsWithApprovalGate(rawTools, messages);

    const clientToClose = mcpClient;
    mcpClient = null;

    const modelId = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const result = streamText({
      model: google(modelId),
      system: buildGenieSystemPrompt(user),
      messages: await convertToModelMessages(messages),
      tools: gatedTools,
      stopWhen: stepCountIs(10),
      onFinish: async () => {
        await clientToClose.close().catch(() => {});
      },
    });

    return result.toUIMessageStreamResponse();
  } catch (err) {
    if (mcpClient) {
      await mcpClient.close().catch(() => {});
    }
    return handleApiError(err);
  }
}
