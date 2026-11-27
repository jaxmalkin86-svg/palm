import { ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, DISCLAIMER } from "./theme";
import type { LineReading, PalmReading, Visibility } from "./types";

const VIS_LABEL: Record<Visibility, string> = { clear: "Clear", faint: "Faint", not_visible: "Not visible" };

function Badge({ text, dim }: { text: string; dim?: boolean }) {
  return (
    <View style={[styles.badge, dim && styles.badgeDim]}>
      <Text style={[styles.badgeText, dim && { color: colors.faint }]}>{text}</Text>
    </View>
  );
}

function Line({ line }: { line: LineReading }) {
  const hidden = line.visibility === "not_visible";
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.cardTitle}>{line.name}</Text>
        <Badge text={VIS_LABEL[line.visibility]} dim={hidden} />
      </View>
      {!hidden && <Text style={styles.observation}>{line.observation}</Text>}
      <Text style={styles.body}>{line.meaning}</Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

export default function ReadingView({ reading, header }: { reading: PalmReading; header?: React.ReactNode }) {
  const element = reading.hand_shape.element;
  return (
    <ScrollView contentContainerStyle={styles.container}>
      {header}
      <Text style={styles.title}>Your reading</Text>
      {reading.retake_advice ? <Text style={styles.advice}>Tip for next time: {reading.retake_advice}</Text> : null}

      <View style={[styles.card, styles.summary]}>
        <Text style={styles.body}>{reading.summary}</Text>
      </View>

      {element !== "unknown" && (
        <Section title={`Hand shape: ${element[0].toUpperCase()}${element.slice(1)}`}>
          <Text style={styles.body}>{reading.hand_shape.meaning}</Text>
        </Section>
      )}

      {reading.fingers?.length > 0 && (
        <Section title="Fingers and thumb">
          {reading.fingers.map((f, i) => (
            <View key={i} style={styles.card}>
              <Text style={styles.cardTitle}>{f.feature}</Text>
              <Text style={styles.body}>{f.meaning}</Text>
            </View>
          ))}
        </Section>
      )}

      <Section title="Major lines">
        {reading.major_lines.map((l) => (
          <Line key={l.name} line={l} />
        ))}
      </Section>

      <Section title="Fine lines">
        {reading.minor_lines.map((l, i) => (
          <Line key={`${l.name}-${i}`} line={l} />
        ))}
      </Section>

      {reading.markings.length > 0 && (
        <Section title="Special marks">
          {reading.markings.map((m, i) => (
            <View key={i} style={styles.card}>
              <Text style={styles.cardTitle}>
                {m.type[0].toUpperCase() + m.type.slice(1)} <Text style={styles.observation}>{m.location}</Text>
              </Text>
              <Text style={styles.body}>{m.meaning}</Text>
            </View>
          ))}
        </Section>
      )}

      <Section title="Mounts">
        {reading.mounts.map((m) => (
          <View key={m.name} style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.cardTitle}>Mount of {m.name.replace(/^mount of /i, "")}</Text>
              <Badge text={m.prominence} dim={m.prominence === "flat"} />
            </View>
            <Text style={styles.body}>{m.meaning}</Text>
          </View>
        ))}
      </Section>

      {reading.tradition_note ? (
        <Section title="Across traditions">
          <Text style={styles.body}>{reading.tradition_note}</Text>
        </Section>
      ) : null}

      <Text style={styles.disclaimer}>{DISCLAIMER}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingTop: 60, paddingBottom: 120 },
  title: { color: colors.gold, fontSize: 30, fontWeight: "700", marginBottom: 12 },
  advice: { color: colors.muted, fontStyle: "italic", marginBottom: 12 },
  summary: { borderColor: colors.gold },
  section: { marginTop: 22 },
  sectionTitle: { color: colors.gold, fontSize: 20, fontWeight: "600", marginBottom: 10 },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.cardBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    gap: 6,
  },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: "600", flexShrink: 1 },
  observation: { color: colors.muted, fontSize: 14, fontStyle: "italic", fontWeight: "400" },
  body: { color: colors.text, fontSize: 15, lineHeight: 22 },
  badge: { borderColor: colors.gold, borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  badgeDim: { borderColor: colors.faint },
  badgeText: { color: colors.gold, fontSize: 12, textTransform: "capitalize" },
  disclaimer: { color: colors.faint, fontSize: 12, textAlign: "center", marginTop: 28 },
});
