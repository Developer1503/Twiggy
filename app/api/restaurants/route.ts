import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { searchRestaurants } from "@/lib/commerce";
import { handleApiError } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const sp = req.nextUrl.searchParams;
    const num = (key: string) => {
      const v = sp.get(key);
      if (v === null || v === "") return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    };

    const results = await searchRestaurants(user, {
      city: sp.get("city") ?? undefined,
      cuisine: sp.get("cuisine") ?? undefined,
      veg: sp.get("veg") === "true" ? true : undefined,
      maxPrice: num("maxPrice"),
      minRating: num("minRating"),
      maxEtaMinutes: num("maxEtaMinutes"),
      includeClosed: sp.get("includeClosed") === "true",
      query: sp.get("query") ?? undefined,
      limit: num("limit"),
    });

    return NextResponse.json({ restaurants: results });
  } catch (err) {
    return handleApiError(err);
  }
}
