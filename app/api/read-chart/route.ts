/*
 * POST /api/read-chart: Claude reads a chart image and returns its contents as JSON (see CONV_PROMPT).
 * The browser then validates, normalises and draws it with lib/chart-studio/convert.ts.
 * Needs ANTHROPIC_API_KEY on the server; the key never reaches the browser.
 */
import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { CONV_PROMPT } from "@/lib/chart-studio/convert";

export const runtime = "nodejs";
export const maxDuration = 300;

const MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
type MediaType = (typeof MEDIA_TYPES)[number];
const MAX_BYTES = 20 * 1024 * 1024;

const fail = (code: string, status: number) => NextResponse.json({ error: code }, { status });

/** Pulls the JSON object out of the reply, tolerating a stray code fence. */
function parseReading(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const start = t.indexOf("{"), end = t.lastIndexOf("}");
  if (start < 0 || end <= start) throw new SyntaxError("no object");
  return JSON.parse(t.slice(start, end + 1));
}

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return fail("not_configured", 503);

  let file: File | null = null;
  try {
    const form = await req.formData();
    const f = form.get("image");
    file = f instanceof File ? f : null;
  } catch {
    return fail("image_rejected", 400);
  }
  if (!file || !MEDIA_TYPES.includes(file.type as MediaType) || file.size > MAX_BYTES) return fail("image_rejected", 400);

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      // Reading every value off a chart precisely is worth the extra thinking.
      output_config: { effort: "high" },
      // If the model declines, the API re-runs the request on a fallback model in the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: file.type as MediaType, data: Buffer.from(await file.arrayBuffer()).toString("base64") } },
            { type: "text", text: CONV_PROMPT },
          ],
        },
      ],
    });
    if (response.stop_reason === "refusal") return fail("refused", 422);
    const text = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    try {
      return NextResponse.json({ reading: parseReading(text) });
    } catch {
      return fail("invalid_json", 502);
    }
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return fail("rate_limited", 429);
    if (error instanceof Anthropic.BadRequestError) return fail("image_rejected", 400);
    if (error instanceof Anthropic.AuthenticationError) return fail("not_configured", 503);
    if (error instanceof Anthropic.APIError) return fail("upstream", 502);
    return fail("upstream", 502);
  }
}
