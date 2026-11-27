import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { requestReading } from "./src/api";
import CaptureScreen, { type Photo } from "./src/CaptureScreen";
import ReadingView from "./src/ReadingView";
import { DEFAULT_SETTINGS, deleteReading, loadReadings, loadSettings, saveReading, saveSettings } from "./src/storage";
import { colors, DISCLAIMER } from "./src/theme";
import type { HandRole, PalmReading, ReadingSettings, SavedReading, Tradition } from "./src/types";

type Screen =
  | { name: "home" }
  | { name: "capture" }
  | { name: "reading"; photoUri: string }
  | { name: "result"; reading: PalmReading }
  | { name: "retake"; advice: string }
  | { name: "error"; message: string }
  | { name: "history" }
  | { name: "saved"; item: SavedReading };

const LOADING_LINES = [
  "Tracing your heart line…",
  "Following the fine lines…",
  "Looking for stars and crosses…",
  "Weighing the mounts…",
  "Writing your reading…",
];

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const [history, setHistory] = useState<SavedReading[]>([]);
  const [loadingLine, setLoadingLine] = useState(0);
  const [settings, setSettings] = useState<ReadingSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    loadReadings().then(setHistory);
    loadSettings().then(setSettings);
  }, []);

  function updateSettings(change: Partial<ReadingSettings>) {
    const next = { ...settings, ...change };
    setSettings(next);
    saveSettings(next);
  }

  useEffect(() => {
    if (screen.name !== "reading") return;
    const t = setInterval(() => setLoadingLine((i) => (i + 1) % LOADING_LINES.length), 3500);
    return () => clearInterval(t);
  }, [screen.name]);

  async function handleCaptured(photo: Photo, sweep: Photo[]) {
    setLoadingLine(0);
    setScreen({ name: "reading", photoUri: photo.uri });
    try {
      const reading = await requestReading(photo, sweep, settings);
      if (!reading.is_readable_palm) {
        setScreen({ name: "retake", advice: reading.retake_advice || "Try a sharper, brighter photo of your open palm." });
        return;
      }
      await saveReading(reading);
      setHistory(await loadReadings());
      setScreen({ name: "result", reading });
    } catch (e) {
      setScreen({ name: "error", message: e instanceof Error ? e.message : "Something went wrong." });
    }
  }

  const home = () => setScreen({ name: "home" });
  const capture = () => setScreen({ name: "capture" });

  let content: React.ReactNode;
  switch (screen.name) {
    case "home":
      content = (
        <View style={[styles.fill, styles.center]}>
          <Text style={styles.logo}>✋</Text>
          <Text style={styles.brand}>Palm</Text>
          <Text style={styles.tagline}>Snap your palm. Discover what your lines say, down to the finest ones.</Text>
          <Choice<Tradition>
            label="Tradition"
            value={settings.tradition}
            options={[
              ["western", "Western"],
              ["indian", "Indian"],
              ["chinese", "Chinese"],
            ]}
            onChange={(tradition) => updateSettings({ tradition })}
          />
          <Choice<HandRole>
            label="Which hand"
            value={settings.handRole}
            options={[
              ["dominant", "Writing hand"],
              ["non_dominant", "Other hand"],
            ]}
            onChange={(handRole) => updateSettings({ handRole })}
          />
          <Pressable style={styles.primary} onPress={capture}>
            <Text style={styles.primaryText}>Read my palm</Text>
          </Pressable>
          {history.length > 0 && (
            <Pressable onPress={() => setScreen({ name: "history" })}>
              <Text style={styles.link}>Past readings ({history.length})</Text>
            </Pressable>
          )}
          <Text style={styles.disclaimer}>
            {DISCLAIMER} Your photo is used only to create the reading and is not stored.
          </Text>
        </View>
      );
      break;
    case "capture":
      content = <CaptureScreen onCaptured={handleCaptured} onCancel={home} />;
      break;
    case "reading":
      content = (
        <View style={[styles.fill, styles.center]}>
          <Image source={{ uri: screen.photoUri }} style={styles.preview} />
          <ActivityIndicator color={colors.gold} size="large" />
          <Text style={styles.tagline}>{LOADING_LINES[loadingLine]}</Text>
        </View>
      );
      break;
    case "result":
      content = <ResultWithActions reading={screen.reading} onAgain={capture} onHome={home} />;
      break;
    case "saved":
      content = (
        <ResultWithActions
          reading={screen.item.reading}
          onHome={() => setScreen({ name: "history" })}
          homeLabel="Back"
          onDelete={async () => {
            await deleteReading(screen.item.id);
            setHistory(await loadReadings());
            setScreen({ name: "history" });
          }}
        />
      );
      break;
    case "retake":
    case "error":
      content = (
        <View style={[styles.fill, styles.center]}>
          <Text style={styles.heading}>{screen.name === "retake" ? "Let's try another photo" : "Hmm"}</Text>
          <Text style={styles.tagline}>{screen.name === "retake" ? screen.advice : screen.message}</Text>
          <Pressable style={styles.primary} onPress={capture}>
            <Text style={styles.primaryText}>Try again</Text>
          </Pressable>
          <Pressable onPress={home}>
            <Text style={styles.link}>Home</Text>
          </Pressable>
        </View>
      );
      break;
    case "history":
      content = (
        <ScrollView contentContainerStyle={styles.list}>
          <Text style={styles.heading}>Past readings</Text>
          {history.map((item) => (
            <Pressable key={item.id} style={styles.item} onPress={() => setScreen({ name: "saved", item })}>
              <Text style={styles.itemDate}>{new Date(item.createdAt).toLocaleString()}</Text>
              <Text style={styles.itemText} numberOfLines={2}>
                {item.reading.summary}
              </Text>
            </Pressable>
          ))}
          <Pressable onPress={home}>
            <Text style={styles.link}>Home</Text>
          </Pressable>
        </ScrollView>
      );
      break;
  }

  return (
    <View style={styles.fill}>
      <StatusBar style="light" />
      {content}
    </View>
  );
}

function Choice<T extends string>(props: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.choice}>
      <Text style={styles.choiceLabel}>{props.label}</Text>
      <View style={styles.segments}>
        {props.options.map(([value, text]) => {
          const active = value === props.value;
          return (
            <Pressable
              key={value}
              onPress={() => props.onChange(value)}
              style={[styles.segment, active && styles.segmentActive]}
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{text}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function ResultWithActions(props: {
  reading: PalmReading;
  onHome: () => void;
  onAgain?: () => void;
  onDelete?: () => void;
  homeLabel?: string;
}) {
  return (
    <View style={styles.fill}>
      <ReadingView reading={props.reading} />
      <View style={styles.bar}>
        <Pressable onPress={props.onHome}>
          <Text style={styles.link}>{props.homeLabel ?? "Home"}</Text>
        </Pressable>
        {props.onDelete && (
          <Pressable onPress={props.onDelete}>
            <Text style={[styles.link, { color: colors.danger }]}>Delete</Text>
          </Pressable>
        )}
        {props.onAgain && (
          <Pressable style={styles.primarySmall} onPress={props.onAgain}>
            <Text style={styles.primaryText}>Read again</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: "center", justifyContent: "center", padding: 28, gap: 18 },
  logo: { fontSize: 64 },
  brand: { color: colors.gold, fontSize: 44, fontWeight: "700", letterSpacing: 2 },
  heading: { color: colors.gold, fontSize: 26, fontWeight: "700", textAlign: "center" },
  tagline: { color: colors.text, fontSize: 17, textAlign: "center", lineHeight: 24 },
  primary: { backgroundColor: colors.gold, paddingVertical: 16, paddingHorizontal: 40, borderRadius: 32 },
  primarySmall: { backgroundColor: colors.gold, paddingVertical: 10, paddingHorizontal: 22, borderRadius: 24 },
  primaryText: { color: colors.bg, fontSize: 17, fontWeight: "700" },
  link: { color: colors.gold, fontSize: 16, padding: 8 },
  choice: { alignSelf: "stretch", gap: 6 },
  choiceLabel: { color: colors.muted, fontSize: 13, textAlign: "center" },
  segments: { flexDirection: "row", borderColor: colors.cardBorder, borderWidth: 1, borderRadius: 22, overflow: "hidden" },
  segment: { flex: 1, paddingVertical: 10, alignItems: "center", backgroundColor: colors.card },
  segmentActive: { backgroundColor: colors.gold },
  segmentText: { color: colors.text, fontSize: 14 },
  segmentTextActive: { color: colors.bg, fontWeight: "700" },
  disclaimer: { color: colors.faint, fontSize: 12, textAlign: "center", position: "absolute", bottom: 40, left: 28, right: 28 },
  preview: { width: 180, height: 240, borderRadius: 16, opacity: 0.8 },
  list: { padding: 20, paddingTop: 70, gap: 12 },
  item: { backgroundColor: colors.card, borderColor: colors.cardBorder, borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
  itemDate: { color: colors.muted, fontSize: 13 },
  itemText: { color: colors.text, fontSize: 15 },
  bar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 34,
    backgroundColor: "rgba(26,18,48,0.95)",
    borderTopColor: colors.cardBorder,
    borderTopWidth: 1,
  },
});
