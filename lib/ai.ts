/**
 * Server-side AI calls, via the Google Gemini API (plain fetch, no SDK).
 * Every call is validated with zod and every failure path returns null,
 * so the callers can fall back to rules / templates. Nothing here is needed for the demo to work.
 */
import * as z from "zod/v4";
import { MODELS, PARSE_PREFS_SYSTEM, WRITE_ALERT_SYSTEM } from "./prompts";
import { AlertOutput, AlertSchema, PrefsOutput, PrefsSchema } from "./schemas";
import { copyProblems, numbersAreGrounded, usesFullNames, writtenFromFansSide, type AlertInput } from "./alerts";
import type { Prefs } from "./types";

const API = "https://generativelanguage.googleapis.com/v1beta/models";

export interface GeminiClient {
  key: string;
}

/** Null when no API key is configured: the app then runs entirely on cache + templates. */
export function getClient(): GeminiClient | null {
  const key = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
  return key ? { key } : null;
}

function logError(where: string, err: unknown) {
  console.warn(`[ai] ${where}:`, err instanceof Error ? err.message : err);
}

/** JSON Schema for Gemini's structured output (drops the $schema marker it doesn't need). */
function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  void _ignored;
  return rest;
}

/**
 * One generateContent call that must return JSON. Asks for structured output with the schema;
 * if the model/API version rejects the schema (HTTP 400), retries once with plain JSON mode.
 * Returns the parsed JSON, or null on any failure.
 */
async function generateJson(model: string, system: string, user: string, schema: z.ZodType): Promise<unknown> {
  const c = getClient();
  if (!c) return null;
  const fields = Object.keys((schema as z.ZodObject).shape ?? {}).join(", ");
  const systemText = `${system}\n\nReply with a single JSON object with exactly these keys: ${fields}. No markdown, no extra text.`;

  for (const withSchema of [true, false]) {
    const res = await fetch(`${API}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": c.key },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: "application/json",
          ...(withSchema ? { responseJsonSchema: jsonSchema(schema) } : {}),
        },
      }),
    });
    if (res.status === 400 && withSchema) continue; // schema not accepted: try plain JSON mode
    if (!res.ok) throw new Error(`API ${res.status} ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    };
    const cand = data.candidates?.[0];
    if (!cand || cand.finishReason === "SAFETY") return null;
    const text = (cand.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
    if (!text) return null;
    // tolerate a stray ```json fence
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  }
  return null;
}

/** Plain-language wishes -> Prefs. Returns null on any failure. */
export async function parsePrefsAI(text: string): Promise<Prefs | null> {
  try {
    const out = await generateJson(MODELS.parsePrefs, PARSE_PREFS_SYSTEM, `Fan's message:\n"""${text}"""`, PrefsOutput);
    if (out == null) return null;
    const parsed = PrefsSchema.safeParse(out);
    return parsed.success ? parsed.data : null;
  } catch (err) {
    logError("parse-prefs", err);
    return null;
  }
}

type Copy = { title: string; body: string; whyNow: string };

/**
 * Compact match facts -> a short notification. `earlier` is the copy of the pings this fan already got
 * in this match, so the model doesn't repeat a call to action. Returns null on any failure.
 */
export async function writeAlertAI(input: AlertInput, earlier: Copy[] = []): Promise<Copy | null> {
  try {
    // earlier pings go in a separate section, not the input: their numbers must not count as grounded facts
    const prior = earlier.length
      ? "\n\nPings this fan already got earlier in this match (do not reuse their call to action or phrasing):\n" +
        earlier.map((e, n) => `${n + 1}. ${e.title} | ${e.body}`).join("\n")
      : "";
    const out = await generateJson(MODELS.writeAlert, WRITE_ALERT_SYSTEM, JSON.stringify(input) + prior, AlertOutput);
    if (out == null) return null;
    const parsed = AlertSchema.safeParse(out);
    if (!parsed.success) return null;
    // reject any alert that mentions a number not present in the input
    if (!numbersAreGrounded(parsed.data, input)) {
      console.warn("[ai] write-alert: ungrounded number, using template");
      return null;
    }
    if (!writtenFromFansSide(parsed.data, input)) {
      console.warn("[ai] write-alert: written from the other side, using template");
      return null;
    }
    if (!usesFullNames(parsed.data, input)) {
      console.warn("[ai] write-alert: player named by surname only, using template");
      return null;
    }
    const problems = copyProblems(parsed.data, input, earlier);
    if (problems.length) {
      console.warn(`[ai] write-alert: ${problems.join("; ")}, using template`);
      return null;
    }
    return parsed.data;
  } catch (err) {
    logError("write-alert", err);
    return null;
  }
}
