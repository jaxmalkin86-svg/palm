import AsyncStorage from "@react-native-async-storage/async-storage";
import type { PalmReading, ReadingSettings, SavedReading } from "./types";

// Readings (text only, never photos) are kept on the device.
const KEY = "palm.readings.v1";
const SETTINGS_KEY = "palm.settings.v1";

export const DEFAULT_SETTINGS: ReadingSettings = { tradition: "western", handRole: "dominant" };

export async function loadSettings(): Promise<ReadingSettings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  return raw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<ReadingSettings>) } : DEFAULT_SETTINGS;
}

export async function saveSettings(settings: ReadingSettings) {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export async function loadReadings(): Promise<SavedReading[]> {
  const raw = await AsyncStorage.getItem(KEY);
  return raw ? (JSON.parse(raw) as SavedReading[]) : [];
}

export async function saveReading(reading: PalmReading): Promise<SavedReading> {
  const saved: SavedReading = { id: String(Date.now()), createdAt: new Date().toISOString(), reading };
  const all = await loadReadings();
  await AsyncStorage.setItem(KEY, JSON.stringify([saved, ...all].slice(0, 50)));
  return saved;
}

export async function deleteReading(id: string) {
  const all = await loadReadings();
  await AsyncStorage.setItem(KEY, JSON.stringify(all.filter((r) => r.id !== id)));
}
