import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { PalmReading, ReadingSettings } from "./types";

import { API_URL } from "./config";

// Fine lines need resolution: keep the long edge at ~2000px rather than shrinking hard.
async function prepare(uri: string, width: number, height: number, max = 2000) {
  const longEdge = Math.max(width, height);
  const ctx = ImageManipulator.manipulate(uri);
  if (longEdge > max) {
    ctx.resize(width >= height ? { width: max } : { height: max });
  }
  const image = await ctx.renderAsync();
  const result = await image.saveAsync({ compress: 0.9, format: SaveFormat.JPEG });
  return result.uri;
}

type Photo = { uri: string; width: number; height: number };

export async function requestReading(palm: Photo, sweep: Photo[], settings: ReadingSettings): Promise<PalmReading> {
  const prepared = await prepare(palm.uri, palm.width, palm.height);
  // Scan frames only need hand shape, so they go smaller to keep the upload quick.
  const frames = await Promise.all(sweep.map((f) => prepare(f.uri, f.width, f.height, 1200)));
  const body = new FormData();
  // React Native's FormData accepts { uri, name, type } file parts.
  body.append("tradition", settings.tradition);
  body.append("handRole", settings.handRole);
  body.append("photo", { uri: prepared, name: "palm.jpg", type: "image/jpeg" } as unknown as Blob);
  frames.forEach((uri, i) => body.append("sweep", { uri, name: `sweep-${i}.jpg`, type: "image/jpeg" } as unknown as Blob));

  let res: Response;
  try {
    res = await fetch(`${API_URL}/reading`, { method: "POST", body });
  } catch {
    throw new Error("Couldn't reach the palm reader. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error ?? "Something went wrong. Please try again.");
  }
  return data as PalmReading;
}
