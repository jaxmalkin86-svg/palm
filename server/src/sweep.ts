import sharp from "sharp";

export const SWEEP_VIEWS = [
  "palm side, turning toward the little finger",
  "little-finger edge of the hand (where relationship lines sit)",
  "back of the hand",
  "thumb side of the hand",
] as const;

// Sharpness = spread of a Laplacian edge filter on a small greyscale copy. Blurry frames score low.
export async function sharpness(buf: Buffer): Promise<number> {
  const { channels } = await sharp(buf)
    .greyscale()
    .resize({ width: 480, height: 480, fit: "inside" })
    .convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0], offset: 128 })
    .stats();
  return channels[0].stdev;
}

// Frames arrive in the order they were recorded. Split them into one segment per view
// and keep the sharpest frame of each, so the reader gets one clear shot per angle.
export async function pickSweepFrames(frames: Buffer[]): Promise<{ label: string; image: Buffer }[]> {
  if (frames.length === 0) return [];
  const scores = await Promise.all(frames.map(sharpness));
  const views = Math.min(SWEEP_VIEWS.length, frames.length);
  const picked: { label: string; image: Buffer }[] = [];
  for (let v = 0; v < views; v++) {
    const start = Math.floor((v * frames.length) / views);
    const end = Math.floor(((v + 1) * frames.length) / views);
    let best = start;
    for (let i = start; i < end; i++) if (scores[i] > scores[best]) best = i;
    picked.push({ label: SWEEP_VIEWS[Math.round((v * (SWEEP_VIEWS.length - 1)) / Math.max(1, views - 1))], image: frames[best] });
  }
  return picked;
}
