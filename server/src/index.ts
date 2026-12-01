import Anthropic from "@anthropic-ai/sdk";
import express from "express";
import multer from "multer";
import sharp from "sharp";
import { fileURLToPath } from "node:url";
import { HandRole, readPalm, ReadingError, Speed, Tradition } from "./reading.js";
import { pickSweepFrames } from "./sweep.js";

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

app.get("/health", (_req, res) => {
  res.json({ ok: true });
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
      res.status(502).json({ error: "The palm reader is unavailable right now. Please try again." });
    } else {
      console.error(err);
      res.status(500).json({ error: "Something went wrong reading that photo." });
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
