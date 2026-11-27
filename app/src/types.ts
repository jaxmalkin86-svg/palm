// Mirrors the server's PalmReading schema (server/src/reading.ts).
export type Visibility = "clear" | "faint" | "not_visible";

export interface LineReading {
  name: string;
  visibility: Visibility;
  observation: string;
  meaning: string;
}

export interface PalmReading {
  is_readable_palm: boolean;
  retake_advice: string;
  hand: "left" | "right" | "unknown";
  hand_shape: { element: "earth" | "air" | "fire" | "water" | "unknown"; meaning: string };
  fingers: { feature: string; meaning: string }[];
  major_lines: LineReading[];
  minor_lines: LineReading[];
  mounts: { name: string; prominence: "prominent" | "average" | "flat"; meaning: string }[];
  markings: { type: string; location: string; meaning: string }[];
  tradition_note: string;
  summary: string;
}

export type Tradition = "western" | "indian" | "chinese";
export type HandRole = "dominant" | "non_dominant" | "unknown";
export interface ReadingSettings {
  tradition: Tradition;
  handRole: HandRole;
}

export interface SavedReading {
  id: string;
  createdAt: string;
  reading: PalmReading;
}
