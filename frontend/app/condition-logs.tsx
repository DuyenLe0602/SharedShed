import { COLORS } from "@/constants/colors";
import { createConditionLog } from "@/services/condition-logs-service";
import type {
  ConditionLogStage,
  ConditionRating,
} from "@/types/condition-logs";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

const conditionOptions: ConditionRating[] = [
  "excellent",
  "good",
  "fair",
  "damaged",
];

type LocalPhoto = {
  uri: string;
  capturedAt: Date;
};

export default function ConditionLogScreen() {
  const params = useLocalSearchParams<{
    reservationId: string;
    listingId: string;
    stage: ConditionLogStage;
  }>();

  const [condition, setCondition] = useState<ConditionRating>("good");

  const [notes, setNotes] = useState("");

  const [photos, setPhotos] = useState<LocalPhoto[]>([]);

  const [cameraOpen, setCameraOpen] = useState(false);

  const [takingPhoto, setTakingPhoto] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  const cameraRef = useRef<CameraView | null>(null);

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const handleOpenCamera = async () => {
    if (photos.length >= 5) {
      Alert.alert(
        "Photo limit reached",
        "You can attach up to 5 condition photos.",
      );

      return;
    }

    if (!cameraPermission?.granted) {
      const result = await requestCameraPermission();

      if (!result.granted) {
        Alert.alert(
          "Camera permission required",
          "Camera access is required to create condition photos.",
        );

        return;
      }
    }

    setCameraOpen(true);
  };

  const handleTakePhoto = async () => {
    if (!cameraRef.current || takingPhoto) {
      return;
    }

    setTakingPhoto(true);

    try {
      const result = await cameraRef.current.takePictureAsync({
        quality: 0.8,
      });

      if (!result?.uri) {
        return;
      }

      setPhotos((current) => [
        ...current,
        {
          uri: result.uri,
          capturedAt: new Date(),
        },
      ]);

      setCameraOpen(false);
    } catch (cause) {
      Alert.alert(
        "Could not take photo",
        cause instanceof Error ? cause.message : "Please try again.",
      );
    } finally {
      setTakingPhoto(false);
    }
  };

  const handleRemovePhoto = (indexToRemove: number) => {
    setPhotos((current) =>
      current.filter((_, index) => index !== indexToRemove),
    );
  };

  const handleSubmit = async () => {
    if (photos.length === 0) {
      Alert.alert(
        "Photo required",
        "Take at least one photo before submitting the condition log.",
      );

      return;
    }

    if (!params.reservationId || !params.listingId || !params.stage) {
      Alert.alert(
        "Missing reservation information",
        "The condition log could not be submitted.",
      );

      return;
    }

    setSubmitting(true);

    try {
      await createConditionLog({
        reservationId: params.reservationId,
        listingId: params.listingId,
        stage: params.stage,
        condition,
        notes,
        photos,
      });

      Alert.alert(
        "Condition log submitted",
        "The item condition has been documented successfully.",
        [
          {
            text: "OK",
            onPress: () => router.back(),
          },
        ],
      );
    } catch (cause) {
      console.error("Could not submit condition log:", cause);

      Alert.alert(
        "Could not submit condition log",
        cause instanceof Error ? cause.message : "Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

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
        maxLength={1000}
        style={styles.notesInput}
      />

      <Text style={styles.label}>Condition Photos</Text>

      <Text style={styles.photoHelp}>
        Take 1–5 photos of the item. Existing photos cannot be uploaded.
      </Text>

      <View style={styles.photoRow}>
        {photos.map((photo, index) => (
          <View
            key={`${photo.uri}-${index}`}
            style={styles.photoPreviewContainer}
          >
            <Image
              source={{
                uri: photo.uri,
              }}
              style={styles.photoPreview}
              contentFit="cover"
            />

            <Pressable
              style={styles.removePhotoButton}
              onPress={() => handleRemovePhoto(index)}
            >
              <Text style={styles.removePhotoText}>Remove</Text>
            </Pressable>
          </View>
        ))}
      </View>

      {photos.length < 5 && (
        <Pressable
          style={styles.cameraButton}
          disabled={submitting}
          onPress={() => void handleOpenCamera()}
        >
          <Text style={styles.cameraButtonText}>Take Photo</Text>
        </Pressable>
      )}

      <Text style={styles.photoCount}>{photos.length}/5 photos</Text>

      <Pressable
        style={[styles.submitButton, submitting && styles.disabledButton]}
        disabled={submitting}
        onPress={() => void handleSubmit()}
      >
        <Text style={styles.submitButtonText}>
          {submitting ? "Submitting..." : "Submit Condition Log"}
        </Text>
      </Pressable>

      <Pressable
        style={styles.cancelButton}
        disabled={submitting}
        onPress={() => router.back()}
      >
        <Text style={styles.cancelButtonText}>Cancel</Text>
      </Pressable>

      <Modal
        visible={cameraOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setCameraOpen(false)}
      >
        <View style={styles.cameraContainer}>
          <CameraView ref={cameraRef} style={styles.camera} facing="back" />

          <View style={styles.cameraControls}>
            <Pressable
              style={styles.cameraCancelButton}
              disabled={takingPhoto}
              onPress={() => setCameraOpen(false)}
            >
              <Text style={styles.cameraControlText}>Cancel</Text>
            </Pressable>

            <Pressable
              style={[
                styles.captureButton,
                takingPhoto && styles.disabledButton,
              ]}
              disabled={takingPhoto}
              onPress={() => void handleTakePhoto()}
            >
              <Text style={styles.captureButtonText}>
                {takingPhoto ? "Taking..." : "Take Photo"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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

  photoHelp: {
    color: COLORS.subtitle,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12,
  },

  photoRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  photoPreviewContainer: {
    width: 100,
  },

  photoPreview: {
    width: 100,
    height: 100,
    borderRadius: 10,
    backgroundColor: COLORS.inputBackground,
  },

  removePhotoButton: {
    marginTop: 6,
    alignItems: "center",
  },

  removePhotoText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: "700",
  },

  cameraButton: {
    backgroundColor: COLORS.inputBackground,
    borderColor: COLORS.divider,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: "center",
    paddingVertical: 12,
    marginTop: 12,
  },

  cameraButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "800",
  },

  photoCount: {
    color: COLORS.subtitle,
    fontSize: 12,
    marginTop: 8,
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

  cameraContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  camera: {
    flex: 1,
  },

  cameraControls: {
    padding: 20,
    gap: 12,
  },

  cameraCancelButton: {
    alignItems: "center",
    paddingVertical: 12,
  },

  cameraControlText: {
    color: COLORS.white,
    fontWeight: "700",
  },

  captureButton: {
    backgroundColor: COLORS.sharedBlue,
    borderRadius: 12,
    alignItems: "center",
    paddingVertical: 14,
  },

  captureButtonText: {
    color: COLORS.buttonText,
    fontSize: 16,
    fontWeight: "800",
  },

  disabledButton: {
    opacity: 0.5,
  },
});
