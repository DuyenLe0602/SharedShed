import { COLORS } from "@/constants/colors";
import { auth, storage } from "@/lib/firebase";
import { getConditionLog } from "@/services/condition-logs-service";
import {
  respondToDispute,
  subscribeToDispute,
} from "@/services/dispute-service";
import type { Dispute } from "@/types/disputes";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { getDownloadURL, ref } from "firebase/storage";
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

type LocalDisputePhoto = { uri: string; capturedAt: Date };
const MAX_PHOTOS = 5;

const reasonLabels: Record<string, string> = {
  item_damaged: "Item Damaged",
  item_not_working: "Item Not Working",
  missing_parts: "Missing Parts",
  item_not_received: "Item Not Received",
  item_not_returned: "Item Not Returned",
  other: "Other",
};

const statusLabels: Record<string, string> = {
  open: "Open",
  awaiting_response: "Awaiting Response",
  under_review: "Under Review",
  resolved: "Resolved",
  closed: "Closed",
};

const resolutionLabels: Record<string, string> = {
  no_action: "No Action Required",
  full_refund: "Full Refund Recommended",
  partial_refund: "Partial Refund Recommended",
  deposit_deduction: "Deposit Deduction Recommended",
};

export default function ViewDisputeScreen() {
  const { reservationId } = useLocalSearchParams<{
    reservationId: string;
  }>();

  const [dispute, setDispute] = useState<Dispute | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [loadingPhotos, setLoadingPhotos] = useState(false);

  const [responseUrls, setResponseUrls] = useState<string[]>([]);
  const [responsePhotoError, setResponsePhotoError] = useState<string | null>(
    null,
  );
  const [responsePhotosLoading, setResponsePhotosLoading] = useState(false);
  const [responseText, setResponseText] = useState("");
  const [responsePhotos, setResponsePhotos] = useState<LocalDisputePhoto[]>([]);
  const [submittingResponse, setSubmittingResponse] = useState(false);
  const [openingCamera, setOpeningCamera] = useState(false);

  const [initialLogAvailable, setInitialLogAvailable] = useState(false);
  const [returnLogAvailable, setReturnLogAvailable] = useState(false);

  // Listen for changes to this dispute.
  useEffect(() => {
    if (!reservationId) {
      setError("Missing reservation ID.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    return subscribeToDispute(
      reservationId,
      (data) => {
        setDispute(data);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      },
    );
  }, [reservationId]);

  // Load evidence photo URLs.
  useEffect(() => {
    const paths = dispute?.evidencePaths ?? [];

    if (paths.length === 0) {
      setPhotoUrls([]);
      setPhotoError(null);
      setLoadingPhotos(false);
      return;
    }

    let active = true;

    async function loadPhotos() {
      setLoadingPhotos(true);
      setPhotoError(null);

      const results = await Promise.allSettled(
        paths.map((path) => getDownloadURL(ref(storage, path))),
      );

      if (!active) return;

      const urls = results
        .filter(
          (result): result is PromiseFulfilledResult<string> =>
            result.status === "fulfilled",
        )
        .map((result) => result.value);

      setPhotoUrls(urls);

      if (results.some((result) => result.status === "rejected")) {
        setPhotoError("Some evidence photos could not be loaded.");
      }

      setLoadingPhotos(false);
    }

    void loadPhotos();

    return () => {
      active = false;
    };
  }, [dispute?.evidencePaths]);

  // Read the respondent's submitted evidence photos.
  useEffect(() => {
    const paths = dispute?.responseEvidenceUrls ?? [];
    if (paths.length === 0) {
      setResponseUrls([]);
      setResponsePhotoError(null);
      setResponsePhotosLoading(false);
      return;
    }

    let active = true;
    async function loadResponsePhotos() {
      setResponsePhotosLoading(true);
      setResponsePhotoError(null);
      const results = await Promise.allSettled(
        paths.map((path) => getDownloadURL(ref(storage, path))),
      );
      if (!active) return;
      setResponseUrls(
        results
          .filter(
            (result): result is PromiseFulfilledResult<string> =>
              result.status === "fulfilled",
          )
          .map((result) => result.value),
      );
      if (results.some((result) => result.status === "rejected")) {
        setResponsePhotoError("Some response photos could not be loaded.");
      }
      setResponsePhotosLoading(false);
    }
    void loadResponsePhotos();
    return () => {
      active = false;
    };
  }, [dispute?.responseEvidenceUrls]);

  const showMessage = (title: string, message: string) => {
    if (Platform.OS === "web") window.alert(`${title}\n\n${message}`);
    else Alert.alert(title, message);
  };

  const takeResponsePhoto = async () => {
    if (
      openingCamera ||
      submittingResponse ||
      responsePhotos.length >= MAX_PHOTOS
    )
      return;
    if (Platform.OS === "web") {
      showMessage(
        "Camera unavailable",
        "Capture response photos using the mobile app.",
      );
      return;
    }
    setOpeningCamera(true);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        showMessage(
          "Camera permission needed",
          "Allow camera access to take response photos.",
        );
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.7,
      });
      if (result.canceled || result.assets.length === 0) return;
      const asset = result.assets[0];
      if (asset.mimeType && asset.mimeType !== "image/jpeg") {
        showMessage("Unsupported format", "Please capture a JPEG photo.");
        return;
      }
      setResponsePhotos((existing) =>
        existing.length >= MAX_PHOTOS
          ? existing
          : [...existing, { uri: asset.uri, capturedAt: new Date() }],
      );
    } catch (cause) {
      showMessage(
        "Camera error",
        cause instanceof Error ? cause.message : "Could not capture photo.",
      );
    } finally {
      setOpeningCamera(false);
    }
  };

  const submitResponse = async () => {
    if (!reservationId || submittingResponse || openingCamera) return;
    if (responseText.trim().length < 10 || responseText.trim().length > 2000) {
      showMessage("Response required", "Write between 10 and 2000 characters.");
      return;
    }
    setSubmittingResponse(true);
    try {
      await respondToDispute({
        reservationId,
        response: responseText.trim(),
        photos: responsePhotos,
      });
      setResponseText("");
      setResponsePhotos([]);
      showMessage(
        "Response submitted",
        "Your response is now available for review.",
      );
    } catch (cause) {
      showMessage(
        "Could not submit response",
        cause instanceof Error ? cause.message : "Try again.",
      );
    } finally {
      setSubmittingResponse(false);
    }
  };

  // Check existing condition logs.
  useEffect(() => {
    if (!reservationId) return;

    let active = true;

    async function loadConditionLogs() {
      try {
        const [initialLog, returnLog] = await Promise.all([
          getConditionLog(reservationId, "before_handoff"),
          getConditionLog(reservationId, "before_return"),
        ]);

        if (!active) return;

        setInitialLogAvailable(initialLog !== null);
        setReturnLogAvailable(returnLog !== null);
      } catch (err) {
        console.error("Could not load condition logs:", err);
      }
    }

    void loadConditionLogs();

    return () => {
      active = false;
    };
  }, [reservationId]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={COLORS.sharedBlue} size="large" />
        <Text style={styles.infoText}>Loading dispute...</Text>
      </View>
    );
  }

  if (error || !dispute) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>
          {error ? "Could Not Load Dispute" : "Dispute Not Found"}
        </Text>

        <Text style={styles.infoText}>
          {error ?? "No dispute exists for this reservation."}
        </Text>

        <Pressable style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backButtonText}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const currentUid = auth.currentUser?.uid;
  const isParticipant =
    currentUid === dispute.lenderUid || currentUid === dispute.borrowerUid;
  const canRespond =
    !!currentUid &&
    isParticipant &&
    currentUid !== dispute.createdByUid &&
    dispute.status === "open" &&
    dispute.response === null;
  const isReporter = currentUid === dispute.createdByUid;
  const busy = submittingResponse || openingCamera;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Dispute Details</Text>

      <Text style={styles.subtitle}>
        Review the reported issue and its supporting evidence.
      </Text>

      <View style={styles.card}>
        <Text style={styles.label}>Status</Text>
        <Text style={styles.statusText}>
          {statusLabels[dispute.status] ?? dispute.status}
        </Text>

        <View style={styles.divider} />

        <Text style={styles.label}>Reason</Text>
        <Text style={styles.value}>
          {reasonLabels[dispute.reason] ?? dispute.reason}
        </Text>

        <View style={styles.divider} />

        <Text style={styles.label}>Description</Text>
        <Text style={styles.description}>{dispute.description}</Text>
      </View>

      <Text style={styles.sectionTitle}>Additional Evidence</Text>

      <View style={styles.card}>
        {loadingPhotos ? (
          <ActivityIndicator color={COLORS.sharedBlue} />
        ) : photoUrls.length === 0 ? (
          <Text style={styles.infoText}>
            No additional evidence photos available.
          </Text>
        ) : (
          <View style={styles.photoGrid}>
            {photoUrls.map((url, index) => (
              <Image
                key={`${index}-${url}`}
                source={{ uri: url }}
                style={styles.photo}
                contentFit="contain"
                cachePolicy="none"
                onLoad={() => {
                  console.log("Expo Image: Evidence loaded successfully");
                }}
                onError={(error) => {
                  console.error("Expo Image error:", error);
                }}
              />
            ))}
          </View>
        )}

        {photoError && <Text style={styles.infoText}>{photoError}</Text>}
      </View>

      <Text style={styles.sectionTitle}>Other Participant's Response</Text>
      <View style={styles.card}>
        {dispute.response !== null ? (
          <>
            <Text style={styles.description}>{dispute.response}</Text>
            <Text style={styles.label}>Response Evidence</Text>
            {responsePhotosLoading ? (
              <ActivityIndicator color={COLORS.sharedBlue} />
            ) : responseUrls.length > 0 ? (
              <View style={styles.photoGrid}>
                {responseUrls.map((url, index) => (
                  <Image
                    key={`${index}-${url}`}
                    source={{ uri: url }}
                    style={styles.photo}
                    contentFit="contain"
                    cachePolicy="none"
                  />
                ))}
              </View>
            ) : (
              <Text style={styles.infoText}>
                No additional response photos.
              </Text>
            )}
            {responsePhotoError && (
              <Text style={styles.infoText}>{responsePhotoError}</Text>
            )}
          </>
        ) : canRespond ? (
          <>
            <Text style={styles.infoText}>
              Explain your side of the situation. Your response can only be
              submitted once.
            </Text>
            <TextInput
              value={responseText}
              onChangeText={setResponseText}
              editable={!busy}
              multiline
              maxLength={2000}
              placeholder="Describe what happened from your perspective..."
              placeholderTextColor={COLORS.subtitle}
              style={styles.responseInput}
            />
            <Text style={styles.infoText}>
              {responseText.length}/2000 characters
            </Text>
            <Text style={styles.label}>
              Optional Photo Evidence ({responsePhotos.length}/5)
            </Text>
            {responsePhotos.length > 0 && (
              <View style={styles.photoGrid}>
                {responsePhotos.map((photo, index) => (
                  <View
                    key={`${photo.uri}-${index}`}
                    style={styles.responsePhotoItem}
                  >
                    <Image
                      source={{ uri: photo.uri }}
                      style={styles.photoPreview}
                      contentFit="cover"
                    />
                    <Pressable
                      disabled={busy}
                      style={styles.removeButton}
                      onPress={() =>
                        setResponsePhotos((current) =>
                          current.filter((_, i) => i !== index),
                        )
                      }
                    >
                      <Text style={styles.removeButtonText}>Remove</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
            {responsePhotos.length < MAX_PHOTOS && (
              <Pressable
                disabled={busy}
                style={[styles.outlineButton, busy && styles.disabledButton]}
                onPress={() => void takeResponsePhoto()}
              >
                <Text style={styles.outlineButtonText}>
                  {openingCamera ? "Opening Camera..." : "+ Take Photo"}
                </Text>
              </Pressable>
            )}
            <Pressable
              disabled={busy}
              style={[styles.submitButton, busy && styles.disabledButton]}
              onPress={() => void submitResponse()}
            >
              <Text style={styles.backButtonText}>
                {submittingResponse ? "Submitting..." : "Submit Response"}
              </Text>
            </Pressable>
          </>
        ) : isReporter && dispute.status === "open" ? (
          <Text style={styles.infoText}>
            Waiting for the other participant to respond.
          </Text>
        ) : (
          <Text style={styles.infoText}>
            {dispute.status === "open"
              ? "A response cannot be submitted from this account."
              : "This dispute is no longer accepting responses."}
          </Text>
        )}
      </View>

      <Text style={styles.sectionTitle}>Condition Log Evidence</Text>

      <View style={styles.card}>
        <Text style={styles.label}>Initial Condition Log</Text>
        <Text style={styles.infoText}>
          {initialLogAvailable ? "Available for review" : "Not available"}
        </Text>

        <View style={styles.divider} />

        <Text style={styles.label}>Return Condition Log</Text>
        <Text style={styles.infoText}>
          {returnLogAvailable ? "Available for review" : "Not available"}
        </Text>

        <Text style={styles.note}>
          Condition Logs remain associated with the original reservation.
        </Text>
      </View>

      {dispute.status === "resolved" && (
        <>
          <Text style={styles.sectionTitle}>Final Dispute Resolution</Text>

          <View style={styles.card}>
            <Text style={styles.label}>Status</Text>
            <Text style={styles.statusText}>Resolved</Text>

            <View style={styles.divider} />

            <Text style={styles.label}>Administrator Decision</Text>

            <Text style={styles.value}>
              {dispute.resolution
                ? (resolutionLabels[dispute.resolution] ?? dispute.resolution)
                : "Not specified"}
            </Text>

            <View style={styles.divider} />

            <Text style={styles.label}>Resolution Notes</Text>

            <Text style={styles.description}>
              {dispute.resolutionNotes || "No additional resolution notes."}
            </Text>

            <Text style={styles.note}>
              Financial resolutions are recommendations only. No refunds or
              deposit deductions are processed automatically by Shared Shed.
            </Text>
          </View>
        </>
      )}

      <Text style={styles.sectionTitle}>Reservation Information</Text>

      <View style={styles.card}>
        <Text style={styles.label}>Reservation ID</Text>
        <Text style={styles.infoText} selectable>
          {dispute.reservationId}
        </Text>

        <View style={styles.divider} />

        <Text style={styles.label}>Dispute ID</Text>
        <Text style={styles.infoText} selectable>
          {dispute.disputeId}
        </Text>
      </View>

      <Pressable style={styles.backButton} onPress={() => router.back()}>
        <Text style={styles.backButtonText}>Go Back</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  center: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 16,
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
    marginTop: 6,
    marginBottom: 24,
  },

  sectionTitle: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: "800",
    marginTop: 24,
    marginBottom: 12,
  },

  card: {
    backgroundColor: COLORS.inputBackground,
    borderColor: COLORS.divider,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 10,
  },

  label: {
    color: COLORS.subtitle,
    fontSize: 13,
    fontWeight: "600",
  },

  value: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "700",
  },

  statusText: {
    color: COLORS.shedYellow,
    fontSize: 16,
    fontWeight: "800",
  },

  description: {
    color: COLORS.white,
    fontSize: 14,
    lineHeight: 22,
  },

  infoText: {
    color: COLORS.subtitle,
    fontSize: 13,
    lineHeight: 20,
  },

  photoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  photo: {
    width: "47%",
    height: 180,
    borderRadius: 10,
    backgroundColor: COLORS.background,
  },

  divider: {
    height: 1,
    backgroundColor: COLORS.divider,
    marginVertical: 8,
  },

  note: {
    color: COLORS.subtitle,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 12,
  },

  responseInput: {
    minHeight: 125,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.divider,
    backgroundColor: COLORS.background,
    color: COLORS.white,
    textAlignVertical: "top",
  },
  responsePhotoItem: { width: "47%", gap: 8 },
  photoPreview: { width: "100%", height: 150, borderRadius: 10 },
  removeButton: {
    borderWidth: 1,
    borderColor: COLORS.divider,
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: "center",
  },
  removeButtonText: { color: COLORS.white, fontSize: 12, fontWeight: "700" },
  outlineButton: {
    borderWidth: 1,
    borderColor: COLORS.sharedBlue,
    borderRadius: 10,
    alignItems: "center",
    paddingVertical: 12,
  },
  outlineButtonText: { color: COLORS.sharedBlue, fontWeight: "800" },
  submitButton: {
    backgroundColor: COLORS.sharedBlue,
    borderRadius: 10,
    alignItems: "center",
    paddingVertical: 14,
  },
  disabledButton: { opacity: 0.5 },
  backButton: {
    backgroundColor: COLORS.sharedBlue,
    borderRadius: 10,
    alignItems: "center",
    paddingVertical: 14,
    marginTop: 28,
  },

  backButtonText: {
    color: COLORS.buttonText,
    fontSize: 14,
    fontWeight: "800",
  },
});
