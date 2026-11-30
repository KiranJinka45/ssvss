import { NextRequest, NextResponse } from "next/server";
import { createAppUser, USER_REGISTRY_COOKIE } from "@/lib/userStore";
import { validateEmailWithTypoCheck } from "@/lib/validation";
import { validateIndianMobile } from "@/lib/phoneValidation";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`signup:${ip}`, 10, 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many requests. Please wait ${rate.retryAfterSeconds}s and try again.` },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    const rawName: string = body.name || "";
    const rawEmail: string = body.email || "";
    const rawPhone: string = body.phone || "";

    const cleanName = rawName.trim();
    if (cleanName.length < 2) {
      return NextResponse.json(
        { error: "Please enter your full name (at least 2 characters)." },
        { status: 400 }
      );
    }

    const emailCheck = validateEmailWithTypoCheck(rawEmail);
    if (!emailCheck.isValid) {
      return NextResponse.json(
        { error: emailCheck.error || "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const phoneCheck = validateIndianMobile(rawPhone);
    if (!phoneCheck.isValid) {
      return NextResponse.json(
        { error: phoneCheck.error || "Please enter a valid 10-digit Indian mobile number." },
        { status: 400 }
      );
    }

    const { user, alreadyExists, cookieValue } = await createAppUser(
      cleanName,
      emailCheck.normalized,
      phoneCheck.formattedPhone
    );

    const response = NextResponse.json({
      success: true,
      alreadyExists,
      user,
      message: alreadyExists
        ? "Account already exists for this email. Redirecting to Login..."
        : "Account created successfully! Please log in with OTP.",
    });

    response.cookies.set(USER_REGISTRY_COOKIE, cookieValue, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30, // 30 days
    });

    return response;
  } catch (err: any) {
    console.error("API /api/auth/signup error:", err);
    return NextResponse.json(
      { error: "Failed to create account. Please try again." },
      { status: 500 }
    );
  }
}
