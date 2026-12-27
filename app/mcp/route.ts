import { NextRequest, NextResponse } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import { authenticateBearer } from "@/lib/auth";
import { createTwiggyMcpServer } from "@/lib/mcp/server";

async function handleMcpRequest(req: NextRequest): Promise<Response> {
  const user = await authenticateBearer(req.headers.get("authorization"));
  if (!user) {
    return NextResponse.json(
      {
        error: {
          code: "UNAUTHORIZED",
          message: "Invalid or missing bearer token.",
          recovery: "Provide a valid Authorization: Bearer <token> header.",
        },
      },
      { status: 401 }
    );
  }

  const server = createTwiggyMcpServer(user);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);
  return transport.handleRequest(req);
}

export async function POST(req: NextRequest) {
  return handleMcpRequest(req);
}

export async function GET(req: NextRequest) {
  return handleMcpRequest(req);
}

export async function DELETE(req: NextRequest) {
  return handleMcpRequest(req);
}
