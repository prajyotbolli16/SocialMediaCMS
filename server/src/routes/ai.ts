import { Router } from "express";
import { z } from "zod";

import { config } from "../config/env.js";
import { HttpError } from "../utils/errors.js";
import { sendData } from "../utils/http.js";

export const aiRouter = Router();

const aiRequestSchema = z.object({
  topic: z.string().trim().min(1).max(1000),
  caption: z.string().max(5000).optional().default(""),
  platform: z.enum(["instagram", "linkedin", "tiktok", "youtube"]).optional(),
  tone: z.enum(["friendly", "professional", "playful", "inspiring", "concise"]),
});

async function generateText(prompt: string) {
  if (!config.aiApiKey || !["openai", "gemini"].includes(config.aiProvider)) {
    throw new HttpError(
      503,
      "AI_NOT_CONFIGURED",
      "AI generation is unavailable until a supported AI provider is configured.",
    );
  }

  const isGemini = config.aiProvider === "gemini";
  const endpoint = isGemini
    ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.aiModel)}:generateContent`
    : "https://api.openai.com/v1/chat/completions";
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(isGemini
          ? { "x-goog-api-key": config.aiApiKey }
          : { Authorization: `Bearer ${config.aiApiKey}` }),
      },
      body: JSON.stringify(
        isGemini
          ? { contents: [{ parts: [{ text: prompt }] }] }
          : {
              model: config.aiModel,
              messages: [
                { role: "system", content: "Return only the requested social media content." },
                { role: "user", content: prompt },
              ],
              temperature: 0.7,
            },
      ),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new HttpError(
      timedOut ? 504 : 502,
      timedOut ? "AI_TIMEOUT" : "AI_PROVIDER_UNAVAILABLE",
      timedOut ? "The AI request timed out. Please retry." : "The AI provider could not be reached.",
    );
  }

  if (!response.ok) {
    throw new HttpError(502, "AI_PROVIDER_FAILED", "The AI provider could not complete the request.");
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new HttpError(502, "AI_PROVIDER_FAILED", "The AI provider returned an invalid response.");
  }
  if (typeof payload !== "object" || payload === null) {
    throw new HttpError(502, "AI_PROVIDER_FAILED", "The AI provider returned an invalid response.");
  }

  let text: unknown;
  if (isGemini && "candidates" in payload && Array.isArray(payload.candidates)) {
    const candidate = payload.candidates[0];
    if (typeof candidate === "object" && candidate !== null && "content" in candidate) {
      const content = candidate.content;
      if (typeof content === "object" && content !== null && "parts" in content) {
        const parts = content.parts;
        if (Array.isArray(parts) && parts[0] && typeof parts[0] === "object" && "text" in parts[0]) {
          text = parts[0].text;
        }
      }
    }
  } else if ("choices" in payload && Array.isArray(payload.choices)) {
    const choice = payload.choices[0];
    if (typeof choice === "object" && choice !== null && "message" in choice) {
      const message = choice.message;
      if (typeof message === "object" && message !== null && "content" in message) {
        text = message.content;
      }
    }
  }

  if (typeof text !== "string" || !text.trim()) {
    throw new HttpError(502, "AI_PROVIDER_FAILED", "The AI provider returned no usable content.");
  }
  return text.trim();
}

aiRouter.post("/caption", async (request, response, next) => {
  try {
    const input = aiRequestSchema.parse(request.body);
    const platform = input.platform ?? "instagram";
    const caption = await generateText(
      `Write one original ${input.tone} ${platform} caption about: ${input.topic}. ` +
        `Keep it within ${platform === "youtube" ? 5000 : platform === "linkedin" ? 3000 : 2200} characters. ` +
        (input.caption ? `Use this draft as context, not as text to repeat: ${input.caption}` : ""),
    );
    return sendData(response, { caption });
  } catch (error) {
    next(error);
  }
});

aiRouter.post("/hashtags", async (request, response, next) => {
  try {
    const input = aiRequestSchema.parse(request.body);
    const text = await generateText(
      `Suggest 5 to 12 relevant hashtags for this ${input.tone} social post: ` +
        `${input.caption || input.topic}. Return only hashtags separated by spaces.`,
    );
    const hashtags = Array.from(
      new Set(
        (text.match(/#[A-Za-z0-9_]{1,50}/g) ?? [])
          .map((hashtag) => hashtag.toLowerCase()),
      ),
    ).slice(0, 12);
    if (!hashtags.length) {
      throw new HttpError(502, "AI_PROVIDER_FAILED", "The AI provider returned no valid hashtags.");
    }
    return sendData(response, { hashtags });
  } catch (error) {
    next(error);
  }
});
