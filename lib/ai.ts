/**
 * Server-side AI calls. Every call is validated with zod and every failure path returns null,
 * so the callers can fall back to rules / templates. Nothing here is needed for the demo to work.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { MODELS, PARSE_PREFS_SYSTEM, WRITE_ALERT_SYSTEM } from "./prompts";
import { AlertOutput, AlertSchema, PrefsOutput, PrefsSchema } from "./schemas";
import { numbersAreGrounded, type AlertInput } from "./alerts";
import type { Prefs } from "./types";

let client: Anthropic | null | undefined;

/** Null when no API key is configured: the app then runs entirely on cache + templates. */
export function getClient(): Anthropic | null {
  if (client === undefined) {
    client = process.env.ANTHROPIC_API_KEY ? new Anthropic({ timeout: 20_000, maxRetries: 1 }) : null;
  }
  return client;
}

function logError(where: string, err: unknown) {
  if (err instanceof Anthropic.APIError) console.warn(`[ai] ${where}: API ${err.status} ${err.name}`);
  else console.warn(`[ai] ${where}:`, err instanceof Error ? err.message : err);
}

/** Plain-language wishes -> Prefs, using Claude Sonnet. Returns null on any failure. */
export async function parsePrefsAI(text: string): Promise<Prefs | null> {
  const c = getClient();
  if (!c) return null;
  try {
    const res = await c.messages.parse({
      model: MODELS.parsePrefs,
      max_tokens: 4000,
      system: PARSE_PREFS_SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(PrefsOutput) },
      messages: [{ role: "user", content: `Fan's message:\n"""${text}"""` }],
    });
    if (res.stop_reason === "refusal") return null;
    const parsed = PrefsSchema.safeParse(res.parsed_output);
    return parsed.success ? parsed.data : null;
  } catch (err) {
    logError("parse-prefs", err);
    return null;
  }
}

/** Compact match facts -> a short notification, using Claude Haiku. Returns null on any failure. */
export async function writeAlertAI(input: AlertInput): Promise<{ title: string; body: string; whyNow: string } | null> {
  const c = getClient();
  if (!c) return null;
  try {
    const res = await c.messages.parse({
      model: MODELS.writeAlert,
      max_tokens: 2000,
      system: WRITE_ALERT_SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(AlertOutput) },
      messages: [{ role: "user", content: JSON.stringify(input) }],
    });
    if (res.stop_reason === "refusal") return null;
    const parsed = AlertSchema.safeParse(res.parsed_output);
    if (!parsed.success) return null;
    // reject any alert that mentions a number not present in the input
    if (!numbersAreGrounded(parsed.data, input)) {
      console.warn("[ai] write-alert: ungrounded number, using template");
      return null;
    }
    return parsed.data;
  } catch (err) {
    logError("write-alert", err);
    return null;
  }
}
