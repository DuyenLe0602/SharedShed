import { COLORS } from "@/constants/colors";
import { getConditionLog } from "@/services/condition-logs-service";
import { createDispute } from "@/services/dispute-service";
import type { DisputeReason } from "@/types/disputes";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

const disputeReasons: {
  value: DisputeReason;
  label: string;
}[] = [
  { value: "item_damaged", label: "Item Damaged" },
  { value: "item_not_working", label: "Item Not Working" },
  { value: "missing_parts", label: "Missing Parts" },
  { value: "item_not_received", label: "Item Not Received" },
  { value: "item_not_returned", label: "Item Not Returned" },
  { value: "other", label: "Other" },
];

export default function CreateDisputeScreen() {
  const { reservationId } = useLocalSearchParams<{
    reservationId: string;
  }>();

  const [reason, setReason] = useState<DisputeReason>("item_damaged");

  const [description, setDescription] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [loadingEvidence, setLoadingEvidence] = useState(true);

  const [initialLogAvailable, setInitialLogAvailable] = useState(false);

  const [returnLogAvailable, setReturnLogAvailable] = useState(false);

  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  // Look up existing condition logs.
  // They remain stored under the reservation.
  useEffect(() => {
    if (!reservationId) {
      setLoadingEvidence(false);
      setEvidenceError("Missing reservation ID.");
      return;
    }

    let active = true;

    async function loadEvidence() {
      setLoadingEvidence(true);
      setEvidenceError(null);

      try {
        const [initialLog, returnLog] = await Promise.all([
          getConditionLog(reservationId, "before_handoff"),
          getConditionLog(reservationId, "before_return"),
        ]);

        if (!active) return;

        setInitialLogAvailable(initialLog !== null);
        setReturnLogAvailable(returnLog !== null);
      } catch (error) {
        if (!active) return;

        setEvidenceError(
          error instanceof Error
            ? error.message
            : "Could not load condition logs.",
        );
      } finally {
        if (active) setLoadingEvidence(false);
      }
    }

    void loadEvidence();

    return () => {
      active = false;
    };
  }, [reservationId]);

  const showMessage = (title: string, message: string) => {
    if (Platform.OS === "web") {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const handleSubmit = async () => {
    if (submitting) return;

    if (!reservationId) {
      showMessage(
        "Missing reservation",
        "The reservation could not be identified.",
      );
      return;
    }

    if (description.trim().length < 10) {
      showMessage(
        "Description required",
        "Please describe the problem using at least 10 characters.",
      );
      return;
    }

    setSubmitting(true);

    try {
      await createDispute({
        reservationId,
        reason,
        description: description.trim(),
      });

      if (Platform.OS === "web") {
        window.alert("Your dispute has been submitted successfully.");
        router.back();
      } else {
        Alert.alert(
          "Dispute Submitted",
          "Your dispute has been submitted successfully.",
          [
            {
              text: "OK",
              onPress: () => router.back(),
            },
          ],
        );
      }
    } catch (error) {
      console.error("Could not submit dispute:", error);

      showMessage(
        "Could not submit dispute",
        error instanceof Error ? error.message : "Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>Create Dispute</Text>

      <Text style={styles.subtitle}>
        Report a problem with your reservation. Your existing Condition Logs
        will be available as evidence.
      </Text>

      <Text style={styles.label}>Reason for Dispute</Text>

      <View style={styles.reasonContainer}>
        {disputeReasons.map((option) => (
          <Pressable
            key={option.value}
            style={[
              styles.reasonButton,
              reason === option.value && styles.reasonButtonSelected,
            ]}
            onPress={() => setReason(option.value)}
          >
            <Text
              style={[
                styles.reasonText,
                reason === option.value && styles.reasonTextSelected,
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Describe the Problem</Text>

      <TextInput
        value={description}
        onChangeText={setDescription}
        placeholder="Explain what happened and why you are opening this dispute..."
        placeholderTextColor={COLORS.subtitle}
        multiline
        maxLength={2000}
        style={styles.descriptionInput}
      />

      <Text style={styles.characterCount}>
        {description.length}/2000 characters
      </Text>

      <Text style={styles.label}>Condition Log Evidence</Text>

      <View style={styles.evidenceSection}>
        {loadingEvidence ? (
          <ActivityIndicator color={COLORS.sharedBlue} />
        ) : evidenceError ? (
          <Text style={styles.infoText}>
            Could not verify condition logs: {evidenceError}
          </Text>
        ) : (
          <>
            <Text style={styles.evidenceTitle}>Initial Condition Log</Text>

            <Text style={styles.infoText}>
              {initialLogAvailable
                ? "Available for dispute review"
                : "Not available"}
            </Text>

            <View style={styles.divider} />

            <Text style={styles.evidenceTitle}>Return Condition Log</Text>

            <Text style={styles.infoText}>
              {returnLogAvailable
                ? "Available for dispute review"
                : "Not available yet"}
            </Text>
          </>
        )}

        <Text style={styles.evidenceNote}>
          Available Condition Logs are linked through this reservation. Original
          records are not modified when you submit a dispute.
        </Text>
      </View>

      <Text style={styles.label}>Additional Evidence</Text>

      <View style={styles.evidenceSection}>
        <Text style={styles.infoText}>
          Optional photo attachments will be added in the next step.
        </Text>
      </View>

      <Pressable
        style={[styles.submitButton, submitting && styles.disabledButton]}
        disabled={submitting}
        onPress={() => void handleSubmit()}
      >
        <Text style={styles.submitButtonText}>
          {submitting ? "Submitting..." : "Submit Dispute"}
        </Text>
      </Pressable>

      <Pressable
        style={styles.cancelButton}
        disabled={submitting}
        onPress={() => router.back()}
      >
        <Text style={styles.cancelButtonText}>Cancel</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  content: {
    paddingTop: 58,
    paddingHorizontal: 22,
    paddingBottom: 50,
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

  reasonContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  reasonButton: {
    borderWidth: 1,
    borderColor: COLORS.divider,
    backgroundColor: COLORS.inputBackground,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },

  reasonButtonSelected: {
    backgroundColor: COLORS.shedYellow,
  },

  reasonText: {
    color: COLORS.white,
    fontWeight: "700",
    fontSize: 13,
  },

  reasonTextSelected: {
    color: COLORS.background,
  },

  descriptionInput: {
    minHeight: 140,
    backgroundColor: COLORS.inputBackground,
    borderColor: COLORS.divider,
    borderWidth: 1,
    borderRadius: 12,
    color: COLORS.white,
    padding: 14,
    textAlignVertical: "top",
  },

  characterCount: {
    color: COLORS.subtitle,
    fontSize: 12,
    marginTop: 8,
    textAlign: "right",
  },

  evidenceSection: {
    backgroundColor: COLORS.inputBackground,
    borderColor: COLORS.divider,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },

  evidenceTitle: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "700",
  },

  infoText: {
    color: COLORS.subtitle,
    fontSize: 13,
    lineHeight: 19,
  },

  evidenceNote: {
    color: COLORS.subtitle,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 12,
  },

  divider: {
    height: 1,
    backgroundColor: COLORS.divider,
    marginVertical: 8,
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

  disabledButton: {
    opacity: 0.5,
  },
});
