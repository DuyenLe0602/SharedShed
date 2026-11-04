import { COLORS } from "@/constants/colors";
import { auth, functions, storage } from "@/lib/firebase";
import { getDownloadURL, ref } from "firebase/storage";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { httpsCallable } from "firebase/functions";
import { useEffect, useState } from "react";
import { getConditionLog } from "@/services/condition-logs-service";
import type { ConditionLog } from "@/types/condition-logs";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

type Resolution =
  | "no_action"
  | "full_refund"
  | "partial_refund"
  | "deposit_deduction";

type AdminDispute = {
  disputeId: string;
  reservationId: string;
  listingId: string;
  lenderUid: string;
  borrowerUid: string;
  createdByUid: string;
  reason: string;
  description: string;
  status: string;
  evidencePaths: string[];
  response: string | null;
  responseEvidenceUrls: string[];
  resolution: Resolution | null;
  resolutionNotes: string | null;
};

const getAdminDispute = httpsCallable<
  { disputeId: string },
  { dispute: AdminDispute }
>(functions, "getAdminDispute");

const resolveAdminDispute = httpsCallable<
  {
    disputeId: string;
    resolution: Resolution;
    resolutionNotes: string;
  },
  { success: boolean; status: string }
>(functions, "resolveAdminDispute");

const resolutions: { value: Resolution; label: string }[] = [
  { value: "no_action", label: "No Action" },
  { value: "full_refund", label: "Full Refund Recommended" },
  { value: "partial_refund", label: "Partial Refund Recommended" },
  { value: "deposit_deduction", label: "Deposit Deduction Recommended" },
];

export default function AdminDisputeReview() {
  const { reservationId } = useLocalSearchParams<{
    reservationId: string;
  }>();

  const [dispute, setDispute] = useState<AdminDispute | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolution, setResolution] = useState<Resolution>("no_action");
  const [notes, setNotes] = useState("");
  const [originalPhotos, setOriginalPhotos] = useState<string[]>([]);
  const [responsePhotos, setResponsePhotos] = useState<string[]>([]);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [initialLog, setInitialLog] = useState<ConditionLog | null>(null);
  const [returnLog, setReturnLog] = useState<ConditionLog | null>(null);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsError, setLogsError] = useState<string | null>(null);

  async function loadDispute() {
    setLoading(true);
    setError(null);

    try {
      const user = auth.currentUser;

      if (!user) {
        throw new Error("You must be signed in.");
      }

      const token = await user.getIdTokenResult(true);
      if (token.claims.admin !== true) {
        throw new Error("Administrator access is required.");
      }

      if (!reservationId) {
        throw new Error("Missing reservation ID.");
      }

      const result = await getAdminDispute({
        disputeId: reservationId,
      });

      setDispute(result.data.dispute);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load dispute.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDispute();
  }, [reservationId]);

  async function handleResolve() {
    if (!dispute || submitting) return;

    if (notes.trim().length < 10 || notes.trim().length > 2000) {
      Alert.alert(
        "Resolution Notes Required",
        "Please enter between 10 and 2000 characters.",
      );
      return;
    }

    setSubmitting(true);

    try {
      await resolveAdminDispute({
        disputeId: dispute.disputeId,
        resolution,
        resolutionNotes: notes.trim(),
      });

      Alert.alert(
        "Dispute Resolved",
        "The administrator decision has been recorded.",
      );

      await loadDispute();
    } catch (cause) {
      Alert.alert(
        "Could Not Resolve Dispute",
        cause instanceof Error ? cause.message : "Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    if (!dispute) return;

    let active = true;

    async function loadEvidencePhotos() {
      if (!dispute) return;

      setPhotosLoading(true);
      setPhotoError(null);
      setOriginalPhotos([]);
      setResponsePhotos([]);

      const loadUrls = async (paths: string[]) => {
        const results = await Promise.allSettled(
          paths.map((path) => getDownloadURL(ref(storage, path))),
        );

        return {
          urls: results
            .filter(
              (result): result is PromiseFulfilledResult<string> =>
                result.status === "fulfilled",
            )
            .map((result) => result.value),
          failed: results.some((result) => result.status === "rejected"),
        };
      };

      try {
        const [original, response] = await Promise.all([
          loadUrls(dispute.evidencePaths),
          loadUrls(dispute.responseEvidenceUrls),
        ]);

        if (!active) return;

        setOriginalPhotos(original.urls);
        setResponsePhotos(response.urls);

        if (original.failed || response.failed) {
          setPhotoError("Some evidence photos could not be loaded.");
        }
      } catch (error) {
        if (active) {
          setPhotoError("Unable to load evidence photos.");
        }
      } finally {
        if (active) setPhotosLoading(false);
      }
    }

    void loadEvidencePhotos();

    return () => {
      active = false;
    };
  }, [dispute]);

  useEffect(() => {
    if (!reservationId) {
      setLogsLoading(false);
      return;
    }

    let active = true;

    async function loadConditionLogs() {
      setLogsLoading(true);
      setLogsError(null);
      setInitialLog(null);
      setReturnLog(null);

      const results = await Promise.allSettled([
        getConditionLog(reservationId, "before_handoff"),
        getConditionLog(reservationId, "before_return"),
      ]);

      if (!active) return;

      const [initialResult, returnResult] = results;

      if (initialResult.status === "fulfilled") {
        setInitialLog(initialResult.value);
      }

      if (returnResult.status === "fulfilled") {
        setReturnLog(returnResult.value);
      }

      if (
        initialResult.status === "rejected" ||
        returnResult.status === "rejected"
      ) {
        setLogsError(
          "Some condition logs could not be loaded. Check administrator permissions.",
        );
      }

      setLogsLoading(false);
    }

    void loadConditionLogs();

    return () => {
      active = false;
    };
  }, [reservationId]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.sharedBlue} />
        <Text style={styles.subtitle}>Loading dispute...</Text>
      </View>
    );
  }

  if (error || !dispute) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Unable to Load Dispute</Text>
        <Text style={styles.subtitle}>{error ?? "Not found."}</Text>
        <Pressable style={styles.button} onPress={() => router.back()}>
          <Text style={styles.buttonText}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const isParticipant =
    auth.currentUser?.uid === dispute.lenderUid ||
    auth.currentUser?.uid === dispute.borrowerUid;

  const canResolve = dispute.status === "under_review" && !isParticipant;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Admin Dispute Review</Text>
      <Text style={styles.subtitle}>
        Review both participants' statements before making a decision.
      </Text>

      <View style={styles.card}>
        <Text style={styles.label}>Status</Text>
        <Text style={styles.value}>{dispute.status.replace(/_/g, " ")}</Text>

        <Text style={styles.label}>Reason</Text>
        <Text style={styles.value}>{dispute.reason.replace(/_/g, " ")}</Text>

        <Text style={styles.label}>Original Complaint</Text>
        <Text style={styles.description}>{dispute.description}</Text>
      </View>

      <Text style={styles.sectionTitle}>Participant Response</Text>
      <View style={styles.card}>
        <Text style={styles.description}>
          {dispute.response ?? "No response submitted."}
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Evidence</Text>

      <View style={styles.card}>
        <Text style={styles.label}>Original Complaint Photos</Text>

        {photosLoading ? (
          <ActivityIndicator color={COLORS.sharedBlue} />
        ) : originalPhotos.length > 0 ? (
          <View style={styles.photoGrid}>
            {originalPhotos.map((url, index) => (
              <Image
                key={`original-${index}`}
                source={{ uri: url }}
                style={styles.photo}
                contentFit="contain"
                cachePolicy="none"
              />
            ))}
          </View>
        ) : (
          <Text style={styles.subtitle}>No original photos available.</Text>
        )}

        <Text style={styles.label}>Participant Response Photos</Text>

        {photosLoading ? (
          <ActivityIndicator color={COLORS.sharedBlue} />
        ) : responsePhotos.length > 0 ? (
          <View style={styles.photoGrid}>
            {responsePhotos.map((url, index) => (
              <Image
                key={`response-${index}`}
                source={{ uri: url }}
                style={styles.photo}
                contentFit="contain"
                cachePolicy="none"
              />
            ))}
          </View>
        ) : (
          <Text style={styles.subtitle}>No response photos available.</Text>
        )}

        {photoError && <Text style={styles.subtitle}>{photoError}</Text>}
      </View>

      <Text style={styles.sectionTitle}>Condition Log Evidence</Text>

      {logsLoading ? (
        <View style={styles.card}>
          <ActivityIndicator color={COLORS.sharedBlue} />
          <Text style={styles.subtitle}>Loading condition logs...</Text>
        </View>
      ) : (
        <>
          {logsError && (
            <View style={styles.card}>
              <Text style={styles.subtitle}>{logsError}</Text>
            </View>
          )}

          <AdminConditionLogCard
            title="Before Handoff — Lender"
            log={initialLog}
          />

          <AdminConditionLogCard
            title="Before Return — Borrower"
            log={returnLog}
          />
        </>
      )}

      {dispute.status === "resolved" ? (
        <>
          <Text style={styles.sectionTitle}>Final Decision</Text>
          <View style={styles.card}>
            <Text style={styles.value}>
              {dispute.resolution?.replace(/_/g, " ") ?? "Not specified"}
            </Text>
            <Text style={styles.description}>
              {dispute.resolutionNotes ?? "No notes available."}
            </Text>
          </View>
        </>
      ) : canResolve ? (
        <>
          <Text style={styles.sectionTitle}>Resolve Dispute</Text>

          <View style={styles.card}>
            <Text style={styles.label}>Select Resolution</Text>

            {resolutions.map((option) => (
              <Pressable
                key={option.value}
                onPress={() => setResolution(option.value)}
                style={[
                  styles.option,
                  resolution === option.value && styles.selectedOption,
                ]}
              >
                <Text style={styles.value}>
                  {resolution === option.value ? "◉ " : "○ "}
                  {option.label}
                </Text>
              </Pressable>
            ))}

            <Text style={styles.label}>Resolution Notes</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Explain the administrator's decision..."
              placeholderTextColor={COLORS.subtitle}
              multiline
              maxLength={2000}
              style={styles.input}
            />

            <Text style={styles.subtitle}>{notes.length}/2000</Text>

            <Text style={styles.subtitle}>
              Financial resolutions are recommendations only. No money will be
              transferred.
            </Text>

            <Pressable
              disabled={submitting}
              onPress={() => void handleResolve()}
              style={[styles.button, submitting && { opacity: 0.5 }]}
            >
              <Text style={styles.buttonText}>
                {submitting ? "Submitting..." : "Resolve Dispute"}
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        <View style={styles.card}>
          <Text style={styles.subtitle}>
            {isParticipant
              ? "You cannot resolve a dispute involving your own account."
              : "This dispute is not awaiting administrator resolution."}
          </Text>
        </View>
      )}

      <Pressable style={styles.backButton} onPress={() => router.back()}>
        <Text style={styles.buttonText}>Go Back</Text>
      </Pressable>
    </ScrollView>
  );
}

function AdminConditionLogCard({
  title,
  log,
}: {
  title: string;
  log: ConditionLog | null;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{title}</Text>

      {!log ? (
        <Text style={styles.subtitle}>No condition log available.</Text>
      ) : (
        <>
          <Text style={styles.value}>Condition: {log.condition}</Text>

          <Text style={styles.label}>Notes</Text>
          <Text style={styles.description}>
            {log.notes?.trim() || "No additional notes."}
          </Text>

          <Text style={styles.label}>Submitted By</Text>
          <Text style={styles.description} selectable>
            {log.createdByUid}
          </Text>

          <Text style={styles.label}>
            Condition Photos ({log.photos.length})
          </Text>

          <View style={styles.photoGrid}>
            {log.photos.map((photo, index) => (
              <Image
                key={`${title}-${index}`}
                source={{ uri: photo.imageUrl }}
                style={styles.photo}
                contentFit="contain"
                cachePolicy="none"
              />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: 22,
    paddingTop: 58,
    paddingBottom: 50,
  },
  center: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 16,
  },
  title: {
    color: COLORS.white,
    fontSize: 26,
    fontWeight: "800",
  },
  subtitle: {
    color: COLORS.subtitle,
    fontSize: 13,
    marginTop: 8,
  },
  sectionTitle: {
    color: COLORS.white,
    fontSize: 18,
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
    gap: 12,
    marginTop: 16,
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
    textTransform: "capitalize",
  },
  description: {
    color: COLORS.white,
    fontSize: 14,
    lineHeight: 22,
  },
  option: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.divider,
  },
  selectedOption: {
    borderColor: COLORS.sharedBlue,
    backgroundColor: COLORS.background,
  },
  input: {
    minHeight: 120,
    color: COLORS.white,
    backgroundColor: COLORS.background,
    borderColor: COLORS.divider,
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    textAlignVertical: "top",
  },
  button: {
    backgroundColor: COLORS.sharedBlue,
    padding: 15,
    borderRadius: 10,
    alignItems: "center",
  },
  backButton: {
    backgroundColor: COLORS.sharedBlue,
    padding: 15,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 28,
  },
  buttonText: {
    color: COLORS.buttonText,
    fontWeight: "800",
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
});
