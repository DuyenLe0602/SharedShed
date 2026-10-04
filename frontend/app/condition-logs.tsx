import { COLORS } from "@/constants/colors";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import type {
  ConditionLogStage,
  ConditionRating,
} from "@/types/condition-logs";

const conditionOptions: ConditionRating[] = [
  "excellent",
  "good",
  "fair",
  "damaged",
];

export default function ConditionLogScreen() {
  const params = useLocalSearchParams<{
    reservationId: string;
    listingId: string;
    stage: ConditionLogStage;
  }>();

  const [condition, setCondition] = useState<ConditionRating>("good");

  const [notes, setNotes] = useState("");

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Condition Log</Text>

      <Text style={styles.subtitle}>
        Document the item&apos;s condition before continuing.
      </Text>

      <Text style={styles.label}>Condition</Text>

      <View style={styles.conditionRow}>
        {conditionOptions.map((option) => (
          <Pressable
            key={option}
            style={[
              styles.conditionButton,
              condition === option && styles.conditionButtonSelected,
            ]}
            onPress={() => setCondition(option)}
          >
            <Text
              style={[
                styles.conditionButtonText,
                condition === option && styles.conditionButtonTextSelected,
              ]}
            >
              {formatCondition(option)}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Notes</Text>

      <TextInput
        value={notes}
        onChangeText={setNotes}
        placeholder="Describe scratches, dents, wear, or other details..."
        placeholderTextColor={COLORS.subtitle}
        multiline
        style={styles.notesInput}
      />

      <Text style={styles.photoPlaceholder}>
        Camera photos will be added next.
      </Text>

      <Pressable
        style={styles.submitButton}
        onPress={() => {
          console.log({
            reservationId: params.reservationId,
            listingId: params.listingId,
            stage: params.stage,
            condition,
            notes,
          });
        }}
      >
        <Text style={styles.submitButtonText}>Submit Condition Log</Text>
      </Pressable>

      <Pressable style={styles.cancelButton} onPress={() => router.back()}>
        <Text style={styles.cancelButtonText}>Cancel</Text>
      </Pressable>
    </View>
  );
}

function formatCondition(condition: ConditionRating) {
  switch (condition) {
    case "excellent":
      return "Excellent";
    case "good":
      return "Good";
    case "fair":
      return "Fair";
    case "damaged":
      return "Damaged";
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: 58,
    paddingHorizontal: 22,
  },

  title: {
    color: COLORS.white,
    fontSize: 28,
    fontWeight: "800",
  },

  subtitle: {
    color: COLORS.subtitle,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 24,
  },

  label: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 10,
    marginTop: 16,
  },

  conditionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  conditionButton: {
    borderWidth: 1,
    borderColor: COLORS.divider,
    backgroundColor: COLORS.inputBackground,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },

  conditionButtonSelected: {
    backgroundColor: COLORS.shedYellow,
  },

  conditionButtonText: {
    color: COLORS.white,
    fontWeight: "700",
  },

  conditionButtonTextSelected: {
    color: COLORS.background,
  },

  notesInput: {
    minHeight: 120,
    backgroundColor: COLORS.inputBackground,
    borderColor: COLORS.divider,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.white,
    padding: 14,
    textAlignVertical: "top",
  },

  photoPlaceholder: {
    color: COLORS.subtitle,
    marginTop: 20,
  },

  submitButton: {
    backgroundColor: COLORS.sharedBlue,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 13,
    marginTop: 24,
  },

  submitButtonText: {
    color: COLORS.buttonText,
    fontSize: 14,
    fontWeight: "800",
  },

  cancelButton: {
    alignItems: "center",
    paddingVertical: 13,
    marginTop: 10,
  },

  cancelButtonText: {
    color: COLORS.subtitle,
    fontSize: 14,
    fontWeight: "700",
  },
});
