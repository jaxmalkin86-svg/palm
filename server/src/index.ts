import Anthropic from "@anthropic-ai/sdk";
import express from "express";
import multer from "multer";
import sharp from "sharp";
import { fileURLToPath } from "node:url";
import { HandRole, readPalm, ReadingError, Speed, Tradition } from "./reading.js";
import { pickSweepFrames } from "./sweep.js";
import { findApiKey, keyVarNames } from "./apikey.js";

// Photos stay in memory only: never written to disk, discarded after the reading.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const app = express();

// The live-camera web app (public/index.html) is served from the same server.
app.use(
  express.static(fileURLToPath(new URL("../public", import.meta.url)), {
    // Always fetch the newest app page, so phones never keep an old version.
    setHeaders: (res, path) => {
      if (path.endsWith(".html")) res.setHeader("Cache-Control", "no-cache, must-revalidate");
    },
  }),
);

// Open /health in a browser to check the server is set up (never shows the key itself).
app.get("/health", (_req, res) => {
  const k = findApiKey();
  res.json({
    ok: true,
    version: "2.3",
    ai_key_set: Boolean(k),
    ai_key_from: k?.from ?? null,
    ai_key_looks_right: k ? k.key.startsWith("sk-ant-") : false,
    key_like_variables: keyVarNames(),
    access_code_set: Boolean(ACCESS_CODE),
  });
});

const fields = upload.fields([
  { name: "photo", maxCount: 1 },
  { name: "sweep", maxCount: 24 },
  { name: "closeup", maxCount: 10 },
]);

// Normalise every image: honour rotation, cap the size, and drop EXIF (including GPS).
const prepare = (buf: Buffer, max: number) =>
  sharp(buf).rotate().resize({ width: max, height: max, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();

// Optional access code so a public URL can't be used by strangers to spend your API credit.
const ACCESS_CODE = process.env.PALM_ACCESS_CODE?.trim();

app.post("/reading", (req, res, next) => {
  if (ACCESS_CODE && req.get("x-access-code")?.trim() !== ACCESS_CODE) {
    res.status(401).json({ error: "access_code" });
    return;
  }
  next();
}, fields, async (req, res) => {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  const palm = files?.photo?.[0];
  if (!palm) {
    res.status(400).json({ error: "Please attach a photo of your palm." });
    return;
  }
  if (!findApiKey()) {
    console.error("ANTHROPIC_API_KEY is not set on the server");
    res.status(503).json({ error: "The reader isn't set up yet: the server has no Claude API key. In Render, open the palm-reader service, tap Environment, and add ANTHROPIC_API_KEY." });
    return;
  }
  try {
    // The palm close-up keeps high resolution for fine lines; sweep views only need hand shape.
    const palmImage = await prepare(palm.buffer, 2000);
    const sweepFrames = await Promise.all((files?.sweep ?? []).map((f) => prepare(f.buffer, 1200)));
    const views = await pickSweepFrames(sweepFrames);
    // Each close-up's file name carries its region label, e.g. "Upper palm (heart line, finger mounts)".
    const closeups = await Promise.all(
      (files?.closeup ?? []).map(async (f) => ({ label: f.originalname.slice(0, 80), image: await prepare(f.buffer, 2000) })),
    );
    const reading = await readPalm(palmImage, closeups, views, {
      speed: Speed.catch("fast").parse(req.body?.speed),
      tradition: Tradition.catch("western").parse(req.body?.tradition),
      handRole: HandRole.catch("unknown").parse(req.body?.handRole),
      traced: parseTraced(req.body?.traced),
    });
    res.json(reading);
  } catch (err) {
    if (err instanceof ReadingError) {
      res.status(422).json({ error: err.message });
    } else if (err instanceof Anthropic.RateLimitError) {
      res.status(503).json({ error: "Lots of people are getting readings right now. Please try again in a minute." });
    } else if (err instanceof Anthropic.APIError) {
      console.error("Claude API error", err.status, err.message);
      res.status(502).json({ error: explainApiError(err) });
    } else {
      console.error(err);
      const msg = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: `Something went wrong reading that photo (${msg.slice(0, 120)}). Please try again.` });
    }
  }
});

const port = Number(process.env.PORT ?? 8787);
app.listen(port, () => console.log(`Palm reading server on http://localhost:${port}`));

// Lines traced live on the phone: keep only well-formed, small data.
function parseTraced(raw: unknown) {
  try {
    const data = JSON.parse(String(raw ?? "[]"));
    if (!Array.isArray(data)) return [];
    return data.slice(0, 8).flatMap((t) => {
      const name = String(t?.name ?? "").slice(0, 40);
      const path = Array.isArray(t?.path)
        ? t.path.slice(0, 40).map((p: unknown) => (Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [NaN, NaN]))
        : [];
      const ok = path.filter(([x, y]: number[]) => Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 1000 && y >= 0 && y <= 1000);
      return name && ok.length >= 2 ? [{ name, path: ok as [number, number][] }] : [];
    });
  } catch {
    return [];
  }
}

// Plain-language reasons, so whoever runs the app knows what to fix.
function explainApiError(err: InstanceType<typeof Anthropic.APIError>) {
  const text = `${err.message}`.toLowerCase();
  if (err instanceof Anthropic.AuthenticationError)
    return "The server's Claude API key was rejected. In Render, check ANTHROPIC_API_KEY under Environment (make a new key in the Claude Console if needed).";
  if (err instanceof Anthropic.PermissionDeniedError) return "The Claude API key isn't allowed to use this model. Check the key's workspace in the Claude Console.";
  if (text.includes("credit") || text.includes("billing") || err.status === 402)
    return "The Claude account is out of credit. Add credit in the Claude Console under Billing, then try again.";
  if (err instanceof Anthropic.NotFoundError) return "The reading model wasn't found for this API key. Please let the app's developer know.";
  if (err instanceof Anthropic.APIConnectionTimeoutError) return "The reading took too long. Please try again with the Fast reading style.";
  if (err instanceof Anthropic.APIConnectionError) return "The server couldn't reach Claude. Please try again in a minute.";
  if (err.status === 413 || text.includes("too large")) return "The photos were too large to send. Please try again.";
  if (err.status === 529 || err.status === 503) return "Claude is very busy right now. Please try again in a minute.";
  return `The palm reader couldn't finish (error ${err.status ?? "unknown"}). Please try again.`;
}
