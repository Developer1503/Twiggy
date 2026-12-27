import { NextRequest, NextResponse } from "next/server";
import { ensureSchemaAndSeed } from "@/db/bootstrap";
import { createEvalToken } from "@/lib/auth";
import { CommerceError } from "@/lib/commerce";
import { handleApiError } from "@/lib/http";
import type { DietType } from "@/db/schema";

export async function POST(req: NextRequest) {
  try {
    await ensureSchemaAndSeed();
    const body = (await req.json()) as {
      diet?: DietType;
      allergens?: string[];
      city?: string;
      budget?: number;
    };

    if (!body.diet || !body.city || !Array.isArray(body.allergens)) {
      throw new CommerceError(
        "INVALID_INPUT",
        'Body must include "diet", "allergens" (array), and "city".',
        400
      );
    }

    const { token } = await createEvalToken({
      diet: body.diet,
      allergens: body.allergens,
      city: body.city,
      budget: body.budget,
    });

    return NextResponse.json({ token }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
