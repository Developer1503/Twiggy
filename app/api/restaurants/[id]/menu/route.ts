import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getMenu } from "@/lib/commerce";
import { handleApiError } from "@/lib/http";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const { id } = await context.params;
    const sp = req.nextUrl.searchParams;
    const num = (key: string) => {
      const v = sp.get(key);
      if (v === null || v === "") return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };

    const menu = await getMenu(user, id, {
      vegOnly: sp.get("vegOnly") === "true" ? true : undefined,
      maxPrice: num("maxPrice"),
      spiceMax: num("spiceMax"),
      query: sp.get("query") ?? undefined,
    });

    return NextResponse.json(menu);
  } catch (err) {
    return handleApiError(err);
  }
}
