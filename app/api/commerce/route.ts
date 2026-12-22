import { NextRequest, NextResponse } from "next/server";
import { catalog, InputError, mutate, snapshot } from "@/lib/database";
import { endSession, sessionAge, sessionName, staffAllowed, startSession } from "@/lib/staff";
import type { Entry } from "@/lib/commerce";

function response(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.get("scope") === "shop") return response(await catalog());
  if (!(await staffAllowed(request.cookies.get(sessionName)?.value))) return response({ error: "Sign in to access the workspace." }, 401);
  return response(await snapshot());
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const configuredOrigin = process.env.PANTRY_ORIGIN;
  const allowedOrigin = configuredOrigin ? origin === configuredOrigin :
    origin === request.nextUrl.origin || Boolean(host && origin === `${request.nextUrl.protocol}//${host}`);
  if ((origin && !allowedOrigin) ||
      request.headers.get("sec-fetch-site") === "cross-site") return response({ error: "This request came from another site." }, 403);
  const type = request.headers.get("content-type") || "";
  if (!type.startsWith("application/json")) return response({ error: "Send a JSON request." }, 415);
  const token = request.cookies.get(sessionName)?.value;
  try {
    const raw = await request.text();
    if (raw.length > 32_000) return response({ error: "Request is too large." }, 413);
    const input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input)) return response({ error: "Invalid request." }, 400);
    const action = input.action;
    if (action === "login") {
      const next = typeof input.password === "string" ? await startSession(input.password) : null;
      if (!next) return response({ error: "Sign-in failed. Check the password and try again shortly." }, 401);
      const result = response({ ok: true });
      result.cookies.set(sessionName, next, { httpOnly: true, sameSite: "strict", path: "/", maxAge: sessionAge,
        secure: new URL(origin || request.url).protocol === "https:" });
      return result;
    }
    if (action === "logout") {
      await endSession(token);
      const result = response({ ok: true });
      result.cookies.delete(sessionName);
      return result;
    }
    if (action === "checkout" || action === "enquiry") {
      const entry = await mutate(input, action) as Entry;
      return response({ id: entry.id, total: entry.total });
    }
    if (!(await staffAllowed(token))) return response({ error: "Sign in to access the workspace." }, 401);
    return response(await mutate(input, action));
  } catch (error) {
    if (error instanceof InputError || error instanceof SyntaxError) {
      return response({ error: error instanceof InputError ? error.message : "Invalid JSON." }, 400);
    }
    console.error("Commerce request failed", error);
    return response({ error: "The workspace could not save this request." }, 500);
  }
}
