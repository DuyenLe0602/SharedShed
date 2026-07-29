import Ionicons from "@expo/vector-icons/Ionicons";
import { COLORS } from "@/constants/colors";
import type { UnavailableDateRange } from "@/types/listing";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

const weekDays = ["S", "M", "T", "W", "T", "F", "S"];
const pad = (value: number) => String(value).padStart(2, "0");
const toIsoDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const fromIsoDate = (value: string) => new Date(`${value}T12:00:00`);
const addDays = (date: Date, amount: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);

export default function AvailabilityCalendar({ unavailableRanges, value, onChange }: { unavailableRanges: UnavailableDateRange[]; value: { startDate: string; endDate: string } | null; onChange: (value: { startDate: string; endDate: string } | null) => void }) {
  const today = new Date();
  const [month, setMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const days = useMemo(() => {
    const start = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay());
    return Array.from({ length: 42 }, (_, index) => addDays(start, index));
  }, [month]);
  const todayIso = toIsoDate(today);
  const unavailable = (iso: string) => unavailableRanges.some((range) => iso >= range.startDate && iso <= range.endDate);
  const rangeHasUnavailable = (start: string, end: string) => {
    for (let date = fromIsoDate(start); toIsoDate(date) <= end; date = addDays(date, 1)) if (unavailable(toIsoDate(date))) return true;
    return false;
  };
  const select = (iso: string) => {
    if (!value || value.endDate) return onChange({ startDate: iso, endDate: "" });
    if (iso < value.startDate || rangeHasUnavailable(value.startDate, iso)) return onChange({ startDate: iso, endDate: "" });
    onChange({ startDate: value.startDate, endDate: iso });
  };
  const previousDisabled = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
  return <View style={styles.container}>
    <View style={styles.header}><Pressable disabled={previousDisabled} onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} style={styles.nav}><Ionicons name="chevron-back" size={21} color={previousDisabled ? COLORS.tabInactive : COLORS.white} /></Pressable><Text style={styles.month}>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Text><Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} style={styles.nav}><Ionicons name="chevron-forward" size={21} color={COLORS.white} /></Pressable></View>
    <View style={styles.grid}>{weekDays.map((day, index) => <Text key={`${day}-${index}`} style={styles.weekDay}>{day}</Text>)}
      {days.map((date) => {
        const iso = toIsoDate(date); const outside = date.getMonth() !== month.getMonth(); const disabled = iso < todayIso || unavailable(iso); const selected = Boolean(value && iso >= value.startDate && (!value.endDate || iso <= value.endDate));
        return <Pressable key={iso} disabled={disabled || outside} onPress={() => select(iso)} style={[styles.day, selected && styles.selectedDay, disabled && !outside && styles.unavailableDay]}><Text style={[styles.dayText, outside && styles.outsideText, disabled && !outside && styles.disabledText, selected && styles.selectedText]}>{date.getDate()}</Text></Pressable>;
      })}
    </View>
    <View style={styles.legend}><View style={styles.legendItem}><View style={[styles.dot, styles.availableDot]} /><Text style={styles.legendText}>Available</Text></View><View style={styles.legendItem}><View style={[styles.dot, styles.blockedDot]} /><Text style={styles.legendText}>Unavailable</Text></View></View>
    <Text style={styles.help}>{value ? (!value.endDate ? "Choose an end date (tap the same day for one day)." : `${value.startDate} through ${value.endDate}`) : "Choose a start date, then an end date."}</Text>
  </View>;
}

const styles = StyleSheet.create({
  container: { backgroundColor: COLORS.cardBackground, borderWidth: 1, borderColor: COLORS.divider, borderRadius: 18, padding: 14 }, header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }, nav: { width: 38, height: 38, alignItems: "center", justifyContent: "center" }, month: { color: COLORS.white, fontSize: 16, fontWeight: "800" },
  grid: { flexDirection: "row", flexWrap: "wrap" }, weekDay: { width: "14.285%", color: COLORS.subtitle, textAlign: "center", fontSize: 12, fontWeight: "700", paddingVertical: 7 }, day: { width: "14.285%", aspectRatio: 1, alignItems: "center", justifyContent: "center", borderRadius: 20 }, dayText: { color: COLORS.white, fontSize: 13 }, outsideText: { color: COLORS.tabInactive }, unavailableDay: { backgroundColor: "#2A2020" }, disabledText: { color: "#775F5F", textDecorationLine: "line-through" }, selectedDay: { backgroundColor: COLORS.sharedBlue }, selectedText: { color: COLORS.buttonText, fontWeight: "800" },
  legend: { flexDirection: "row", gap: 18, marginTop: 13, justifyContent: "center" }, legendItem: { flexDirection: "row", alignItems: "center", gap: 6 }, dot: { width: 9, height: 9, borderRadius: 5 }, availableDot: { backgroundColor: COLORS.sharedBlue }, blockedDot: { backgroundColor: "#775F5F" }, legendText: { color: COLORS.subtitle, fontSize: 11 }, help: { color: COLORS.subtitle, fontSize: 12, textAlign: "center", marginTop: 10 },
});
