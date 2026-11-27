import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "./theme";

export type Photo = { uri: string; width: number; height: number };

type Props = {
  onCaptured: (palm: Photo, sweep: Photo[]) => void;
  onCancel: () => void;
};

const SWEEP_SECONDS = 8;
const SWEEP_PROMPTS = [
  "Show your palm…",
  "Slowly turn to the little-finger edge…",
  "Keep turning to the back of your hand…",
  "Now the thumb side…",
];

const TIPS = [
  "Open your hand flat, fingers together",
  "Bright, even light. Daylight from a window is best",
  "Fill the outline, about 20 cm away",
  "Hold still and tap the palm to focus",
];

export default function CaptureScreen({ onCaptured, onCancel }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [palm, setPalm] = useState<Photo | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const camera = useRef<CameraView>(null);
  const stopSweep = useRef(false);

  useEffect(() => () => void (stopSweep.current = true), []);

  async function capture() {
    if (!camera.current || busy) return;
    setBusy(true);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 1, skipProcessing: false });
      if (photo) setPalm({ uri: photo.uri, width: photo.width, height: photo.height });
    } finally {
      setBusy(false);
    }
  }

  // The 360 sweep: quick, quiet stills while the hand turns. The server keeps the sharpest per angle.
  async function sweep() {
    if (!camera.current || !palm || sweeping) return;
    setSweeping(true);
    stopSweep.current = false;
    const frames: Photo[] = [];
    const start = Date.now();
    while (!stopSweep.current && Date.now() - start < SWEEP_SECONDS * 1000) {
      setElapsed((Date.now() - start) / 1000);
      try {
        const f = await camera.current?.takePictureAsync({ quality: 0.7, shutterSound: false });
        if (f) frames.push({ uri: f.uri, width: f.width, height: f.height });
      } catch {
        // a dropped frame is fine
      }
    }
    setSweeping(false);
    if (!stopSweep.current) onCaptured(palm, frames.slice(0, 24));
  }

  async function pickFromLibrary() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
    const asset = result.canceled ? null : result.assets[0];
    if (asset) setPalm({ uri: asset.uri, width: asset.width, height: asset.height });
  }

  const prompt = SWEEP_PROMPTS[Math.min(SWEEP_PROMPTS.length - 1, Math.floor((elapsed / SWEEP_SECONDS) * SWEEP_PROMPTS.length))];

  if (!permission) return <View style={styles.fill} />;

  if (!permission.granted) {
    return (
      <View style={[styles.fill, styles.center]}>
        <Text style={styles.title}>Camera access</Text>
        <Text style={styles.body}>
          We need the camera to photograph your palm. The photo is only used to create your reading and is not stored.
        </Text>
        <Pressable style={styles.primary} onPress={requestPermission}>
          <Text style={styles.primaryText}>Allow camera</Text>
        </Pressable>
        <Pressable onPress={pickFromLibrary}>
          <Text style={styles.link}>Choose a photo instead</Text>
        </Pressable>
        <Pressable onPress={onCancel}>
          <Text style={styles.link}>Back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} autofocus="on" />
      <View style={styles.overlay} pointerEvents="box-none">
        <View style={styles.tips}>
          {!palm ? (
            <>
              <Text style={styles.step}>Step 1 of 2: palm close-up</Text>
              {TIPS.map((t) => (
                <Text key={t} style={styles.tip}>
                  • {t}
                </Text>
              ))}
            </>
          ) : (
            <>
              <Text style={styles.step}>Step 2 of 2: 360 hand scan</Text>
              <Text style={styles.tip}>
                Hold your hand about 30 cm away. Tap Start, then slowly turn your hand all the way round for {SWEEP_SECONDS} seconds:
                palm, little-finger edge, back, thumb side.
              </Text>
            </>
          )}
        </View>
        {sweeping ? (
          <View style={styles.sweepBox} pointerEvents="none">
            <Text style={styles.sweepPrompt}>{prompt}</Text>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.min(100, (elapsed / SWEEP_SECONDS) * 100)}%` }]} />
            </View>
          </View>
        ) : (
          <View style={[styles.guide, palm && styles.guideWide]} pointerEvents="none">
            <Text style={styles.guideText}>{palm ? "Whole hand here" : "Palm here"}</Text>
          </View>
        )}
        {palm ? (
          <View style={styles.controls}>
            <Pressable onPress={() => setPalm(null)} style={styles.side} disabled={sweeping}>
              <Text style={styles.sideText}>Retake palm</Text>
            </Pressable>
            <Pressable onPress={sweep} style={[styles.start, sweeping && { opacity: 0.5 }]} disabled={sweeping}>
              <Text style={styles.startText}>{sweeping ? "Scanning…" : "Start scan"}</Text>
            </Pressable>
            <Pressable onPress={() => onCaptured(palm, [])} style={styles.side} disabled={sweeping}>
              <Text style={styles.sideText}>Skip scan</Text>
            </Pressable>
          </View>
        ) : (
        <View style={styles.controls}>
          <Pressable onPress={onCancel} style={styles.side}>
            <Text style={styles.sideText}>Cancel</Text>
          </Pressable>
          <Pressable onPress={capture} style={[styles.shutter, busy && { opacity: 0.5 }]} accessibilityLabel="Take photo" />
          <Pressable onPress={() => setTorch((t) => !t)} style={styles.side}>
            <Text style={styles.sideText}>{torch ? "Light off" : "Light on"}</Text>
          </Pressable>
        </View>
        )}
        {!palm && (
          <Pressable onPress={pickFromLibrary} style={styles.library}>
            <Text style={styles.link}>Choose from photos</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "black" },
  center: { alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: colors.bg, gap: 16 },
  title: { color: colors.gold, fontSize: 24, fontWeight: "700" },
  body: { color: colors.text, fontSize: 16, textAlign: "center", lineHeight: 22 },
  primary: { backgroundColor: colors.gold, paddingVertical: 14, paddingHorizontal: 32, borderRadius: 30 },
  primaryText: { color: colors.bg, fontSize: 17, fontWeight: "700" },
  link: { color: colors.gold, fontSize: 15, padding: 8 },
  overlay: { flex: 1, justifyContent: "space-between", paddingTop: 56, paddingBottom: 24 },
  tips: { marginHorizontal: 16, padding: 12, borderRadius: 12, backgroundColor: "rgba(26,18,48,0.75)" },
  tip: { color: colors.text, fontSize: 14, lineHeight: 21 },
  guide: {
    alignSelf: "center",
    width: "72%",
    aspectRatio: 0.78,
    borderRadius: 120,
    borderWidth: 2,
    borderColor: colors.gold,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  guideText: { color: colors.gold, opacity: 0.8 },
  guideWide: { width: "84%", aspectRatio: 0.7 },
  step: { color: colors.gold, fontSize: 15, fontWeight: "700", marginBottom: 4 },
  sweepBox: { marginHorizontal: 24, padding: 16, borderRadius: 16, backgroundColor: "rgba(26,18,48,0.75)", gap: 12 },
  sweepPrompt: { color: colors.text, fontSize: 20, fontWeight: "600", textAlign: "center" },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: colors.cardBorder, overflow: "hidden" },
  progressFill: { height: 8, backgroundColor: colors.gold },
  start: { backgroundColor: colors.gold, paddingVertical: 16, paddingHorizontal: 26, borderRadius: 32 },
  startText: { color: colors.bg, fontSize: 17, fontWeight: "700" },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "space-around" },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 5, borderColor: colors.gold, backgroundColor: "white" },
  side: { width: 90, alignItems: "center" },
  sideText: { color: "white", fontSize: 15 },
  library: { alignSelf: "center" },
});
