import { NextRequest, NextResponse } from "next/server";
import { saveLead } from "@/lib/supabase";
import { validateIndianMobile } from "@/lib/phoneValidation";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`leads:${ip}`, 15, 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many requests. Please wait ${rate.retryAfterSeconds}s and try again.` },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    const leadType =
      body.leadType ||
      (body.type === "INSTANT_VIDEO_CALL" ? "video_call" : null);

    if (!leadType || !["video_call", "b2b_inquiry"].includes(leadType)) {
      return NextResponse.json(
        { error: "Invalid leadType. Must be 'video_call' or 'b2b_inquiry'." },
        { status: 400 }
      );
    }

    const { leadType: _, ...payload } = body;

    // Require at least one selected saree & valid phone number for video call leads
    if (leadType === "video_call") {
      const hasSelectedSkus =
        Array.isArray(payload.selectedSkus) && payload.selectedSkus.length > 0;
      const hasSingleSku =
        typeof payload.sku === "string" &&
        payload.sku.trim().length > 0 &&
        payload.sku !== "GENERAL_SHOWCASE";

      if (!hasSelectedSkus && !hasSingleSku) {
        return NextResponse.json(
          { error: "Please select at least one saree before requesting a video call." },
          { status: 400 }
        );
      }

      if (payload.phone) {
        const phoneValidation = validateIndianMobile(payload.phone);
        if (!phoneValidation.isValid) {
          return NextResponse.json(
            { error: phoneValidation.error || "Invalid Indian mobile number." },
            { status: 400 }
          );
        }
        payload.phone = `+91${phoneValidation.cleanPhone}`;
      }
    }

    const result = await saveLead(leadType, payload);
    return NextResponse.json(result);
  } catch (err: any) {
    console.error("API /api/leads error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to process lead." },
      { status: 500 }
    );
  }
}
