import { NextResponse } from "next/server";

function getBackendUrl(): string {
  const url = process.env.INTERNAL_BACKEND_URL || "http://127.0.0.1:8000";
  return url.replace(/\/+$/, "");
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, publications, consent } = body;

    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json({ error: "Please provide a valid email address." }, { status: 422 });
    }

    if (!consent) {
      return NextResponse.json({ error: "Consent to the Privacy Notice is required." }, { status: 400 });
    }

    const pubArray = Array.isArray(publications) ? publications : [];
    const payload = {
      email: email.trim(),
      disclosure: pubArray.includes("disclosure"),
      financial_statement: pubArray.includes("financial_statement"),
      annual_report: pubArray.includes("annual_report"),
      announcements: pubArray.includes("announcements"),
      consent: Boolean(consent),
    };

    const cookieHeader = request.headers.get("cookie") || "";
    const backendRes = await fetch(`${getBackendUrl()}/api/v1/investor/alerts/preferences`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookieHeader,
      },
      body: JSON.stringify(payload),
    });

    if (!backendRes.ok) {
      const err = await backendRes.json().catch(() => ({}));
      return NextResponse.json(
        { error: err.detail || "Failed to update alert preferences." },
        { status: backendRes.status }
      );
    }

    const data = await backendRes.json();
    return NextResponse.json({
      success: true,
      message: `Alert preferences saved successfully for ${email}.`,
      data: data.data,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Unable to process subscription.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const cookieHeader = request.headers.get("cookie") || "";
    const backendRes = await fetch(`${getBackendUrl()}/api/v1/investor/alerts/preferences`, {
      headers: {
        Cookie: cookieHeader,
      },
    });

    if (!backendRes.ok) {
      return NextResponse.json({ error: "Failed to fetch preferences" }, { status: backendRes.status });
    }

    const data = await backendRes.json();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "Failed to fetch preferences" }, { status: 500 });
  }
}
