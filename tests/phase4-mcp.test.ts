import "dotenv/config";
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { createTwiggyMcpServer } from "@/lib/mcp/server";
import { POST as mcpPost } from "@/app/mcp/route";
import type { PublicUser } from "@/lib/auth";

const mockUser: PublicUser = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "mcp-test@twiggy.local",
  name: "MCP Test",
  address: "100 MG Road",
  city: "Bengaluru",
  lat: 12.9716,
  lng: 77.5946,
  diet: "veg",
  allergens: ["peanut"],
  defaultBudget: 500,
};

describe("Phase 4: MCP Server", () => {
  it("registers all 8 commerce tools with typed input and output schemas", async () => {
    const server = createTwiggyMcpServer(mockUser);
    const client = new Client({ name: "test-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "add_to_cart",
      "cancel_order",
      "get_menu",
      "place_order",
      "preview_order",
      "search_restaurants",
      "track_order",
      "view_cart",
    ]);

    for (const tool of tools) {
      expect(tool.description).toBeTruthy();
      expect(tool.inputSchema).toBeDefined();
      expect(tool.outputSchema).toBeDefined();
    }

    await client.close();
    await server.close();
  });

  it("returns 401 when Authorization bearer token is missing or malformed", async () => {
    const reqNoAuth = new NextRequest("http://localhost:3000/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    const res1 = await mcpPost(reqNoAuth);
    expect(res1.status).toBe(401);

    const reqBadAuth = new NextRequest("http://localhost:3000/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Basic abc123",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    const res2 = await mcpPost(reqBadAuth);
    expect(res2.status).toBe(401);
  });
});
