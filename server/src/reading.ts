import { findApiKey } from "./apikey.js";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { readFileSync } from "node:fs";
import { z } from "zod";

const REFERENCE = readFileSync(new URL("./palmistry-reference.md", import.meta.url), "utf8");

export const Tradition = z.enum(["western", "indian", "chinese"]);
export const HandRole = z.enum(["dominant", "non_dominant", "unknown"]);
export const Speed = z.enum(["fast", "deep"]);
export type ReadingOptions = {
  tradition: z.infer<typeof Tradition>;
  handRole: z.infer<typeof HandRole>;
  speed: z.infer<typeof Speed>;
  /** Lines the phone traced live on the palm, as points (0-1000) on the first image. */
  traced?: { name: string; path: [number, number][] }[];
};

const Visibility = z.enum(["clear", "faint", "not_visible"]);

const LineReading = z.object({
  name: z.string().describe("Name of the line, e.g. 'Heart line'"),
  visibility: Visibility,
  observation: z
    .string()
    .describe("What is physically seen: start, end, length, depth, curve, breaks, branches, marks on it"),
  meaning: z.string().describe("Traditional palmistry interpretation, warm and specific, 2-4 sentences"),
  path: z
    .array(z.array(z.number()))
    .describe(
      "The line traced on the FIRST image (whole palm) as 4-8 [x, y] points from start to end, x and y from 0 to 1000 (left/top to right/bottom). Empty if not visible there.",
    ),
});

const Marking = z.object({
  type: z.string().describe("e.g. star, cross, island, chain, grille, triangle, square, trident, fork"),
  location: z.string().describe("Where on the palm, e.g. 'on the mount of Jupiter' or 'at the end of the head line'"),
  meaning: z.string(),
});

export const PalmReading = z.object({
  is_readable_palm: z
    .boolean()
    .describe("False if the image is not a human palm, or is too blurry, dark, or far away to see the lines"),
  retake_advice: z
    .string()
    .describe("If not readable or fine lines are hard to see, one short tip to improve the photo; else empty string"),
  hand: z.enum(["left", "right", "unknown"]),
  hand_shape: z.object({
    element: z.enum(["earth", "air", "fire", "water", "unknown"]),
    meaning: z.string(),
  }),
  fingers: z
    .array(z.object({ feature: z.string(), meaning: z.string() }))
    .describe("Notable finger and thumb features you can actually see (lengths, joints, tips); may be empty"),
  major_lines: z.array(LineReading).describe("Heart, head, life and fate lines, in that order"),
  minor_lines: z
    .array(LineReading)
    .describe(
      "Fine lines: sun (Apollo), Mercury, girdle of Venus, relationship lines, travel lines, intuition line, ring of Solomon, line of Mars, worry/stress lines, bracelets (rascettes), children lines, and any others seen. For relationship (marriage) lines, say how many clear and short lines you see, the traditional timing and the shape reading. For children lines, the traditional count.",
    ),
  mounts: z.array(
    z.object({
      name: z.string().describe("Venus, Jupiter, Saturn, Apollo, Mercury, Luna, Mars"),
      prominence: z.enum(["prominent", "average", "flat"]),
      meaning: z.string(),
    }),
  ),
  markings: z.array(Marking).describe("Small special marks; empty array if none are visible"),
  tradition_note: z
    .string()
    .describe("One or two sentences on how the chosen tradition sees this hand differently, or where traditions disagree on a key feature; may be empty"),
  summary: z.string().describe("An overall reading tying it together, 4-6 sentences"),
});

export type PalmReading = z.infer<typeof PalmReading>;

const RULES = `You are an expert palm reader working inside an entertainment app.

Look closely at the photo of the user's palm. Examine it in detail, including the fine and minor lines and small markings, not only the four major lines. Describe what you physically see first, then give the traditional meaning using the reference below. Judge lines relative to the size of the hand, weigh line quality over mere presence, and never let a single sign decide the reading.

Honesty about the image:
- Only report lines and marks you can actually see. If a line is faint, say "faint". If you cannot see a fine line, mark it "not_visible" (meaning "not detected in this photo", not "absent"), and keep its meaning to one short sentence.
- Never invent detail to fill the schema. A shorter, true reading is better than an invented one.
- Mounts are hard to judge from one photo: only call a mount prominent or flat if shading clearly shows it, otherwise "average".
- If the image is not a palm, or is too blurry or dark to read, set is_readable_palm to false, give retake_advice, and keep the other fields minimal.

Tradition and hand:
- The user picks a tradition (Western, Indian or Chinese). Use that tradition's names and emphasis where the reference gives them, and fall back to the Western consensus (Cheiro and Benham) otherwise.
- The user may say whether this is their dominant or non-dominant hand. Frame the non-dominant hand as innate potential and the dominant hand as what they have made of it.

Tone and safety (these override any traditional meaning in the reference):
- Warm, insightful, encouraging, written to "you". Specific to this palm, not generic horoscope text. Phrase meanings as tendencies ("traditionally read as", "suggests"), not certainties.
- Marriage and children: look for these first in the close-up labelled "Marriage and children lines" (the edge of the palm under the little finger), then in the "Marriage line" snapshot and the whole palm. Children lines are tiny upright lines rising from or above a marriage line, so zoom in mentally on that close-up. If they are too small or blurred to see, say so honestly and put a tip in retake_advice (turn the little-finger edge to the camera, curl the fingers slightly, come closer, light from the side). Read relationship (marriage) lines and children lines using the "Marriage, relationships and children" section of the reference: how many clear lines (unions) and short lines (affections), the traditional age timing (name the method, e.g. Benham's), the meaning of each line's shape, and the traditional children count. Always word these as what the tradition reads ("Cheiro reads this as", "traditionally this is read as"), never as a certainty, and only from lines you can actually see. Give separation readings gently, as the tradition's view, never as a prediction of divorce.
- This is for entertainment. Never predict death, lifespan, illness, medical conditions or pregnancy, and never read a partner's or a child's death, widowhood, or a child's health (skip "delicate children" readings). No financial predictions beyond the tradition's own wording ("a partner of note" is fine). Read the life line as vitality and approach to life, never length of life. Read the Mercury (health) line only for business and communication. Reframe or skip traditional readings that predict misfortune (for example a star on Saturn, or crosses ending the fate line).
- If you see a single transverse crease (simian line), describe it only in traditional character terms. Never suggest any palm feature is a medical sign.
- Do not comment on the person's identity, skin, age, or anything beyond the palm reading.`;

const SYSTEM = `${RULES}\n\n<palmistry_reference>\n${REFERENCE}\n</palmistry_reference>`;

const found = findApiKey();
const client = new Anthropic({ apiKey: found?.key ?? null });

const TRADITION_LABEL = { western: "Western", indian: "Indian (Samudrika)", chinese: "Chinese (shou xiang)" };
const HAND_LABEL = {
  dominant: "This is my dominant hand.",
  non_dominant: "This is my non-dominant hand.",
  unknown: "",
};

type LabeledImage = { label: string; image: Buffer };

export async function readPalm(palm: Buffer, closeups: LabeledImage[], views: LabeledImage[], options: ReadingOptions) {
  const jpeg = (buf: Buffer) =>
    ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: buf.toString("base64") } }) as const;
  const closeupBlocks = closeups.flatMap((c) => [{ type: "text" as const, text: `Close-up: ${c.label}` }, jpeg(c.image)]);
  const closeupNote = closeups.length
    ? " The close-ups show single regions in far more detail: read the fine lines in those regions from them."
    : "";
  const viewBlocks = views.flatMap((v) => [{ type: "text" as const, text: `Hand scan view: ${v.label}` }, jpeg(v.image)]);
  const scanNote = views.length
    ? " After the palm close-up are frames from a scan of the hand turning: use them for hand shape, fingers, thumb, knuckles, mounts and the lines on the edges of the hand (relationship lines, travel lines). Read fine palm lines from the close-up."
    : "";
  const tracedNote = options.traced?.length
    ? ` While I scanned, the app traced these creases on the first image (x,y from 0 to 1000): ${options.traced
        .map((t) => `${t.name}: ${t.path.map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).join(" ")}`)
        .join("; ")}. Use them as a guide to where each line runs, but trust what you see in the photos.`
    : "";
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: options.speed === "deep" ? "medium" : "low", format: betaZodOutputFormat(PalmReading) },
    // The system prompt is identical on every request, so cache it.
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "Whole palm (line paths refer to this image):" },
          jpeg(palm),
          ...closeupBlocks,
          ...viewBlocks,
          {
            type: "text",
            text: `Please read my palm using the ${TRADITION_LABEL[options.tradition]} tradition. ${HAND_LABEL[options.handRole]}${closeupNote}${scanNote}${tracedNote}`.trim(),
          },
        ],
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new ReadingError("We couldn't read this photo. Please try a different picture of your palm.");
  }
  if (response.stop_reason === "max_tokens" || !response.parsed_output) {
    throw new ReadingError("The reading came back incomplete. Please try again.");
  }
  return response.parsed_output;
}

export class ReadingError extends Error {}
