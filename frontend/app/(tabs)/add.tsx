import { COLORS } from "@/constants/colors";
import {
  createCurrentUserItem,
  saveCurrentUserItemPhotoPaths,
  uploadCurrentUserItemPhoto,
} from "@/services/items";

import type {
  ItemCategory,
  ItemCondition,
} from "@/types/item";

import Ionicons from "@expo/vector-icons/Ionicons";
import * as ImagePicker from "expo-image-picker";
import { router, type Href } from "expo-router";
import { useState } from "react";

import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

const DEFAULT_CATEGORY =
  "HAND_TOOL" as ItemCategory;

const DEFAULT_CONDITION =
  "SERVICEABLE" as ItemCondition;

const CATEGORY_OPTIONS: {
  label: string;
  value: ItemCategory;
}[] = [
    {
      label: "Hand tools",
      value: "HAND_TOOL" as ItemCategory,
    },
    {
      label: "Power tools",
      value: "POWER_TOOL" as ItemCategory,
    },
    {
      label: "Measuring & testing",
      value: "MEASURING_TESTING" as ItemCategory,
    },
    {
      label: "Access equipment",
      value: "ACCESS_EQUIPMENT" as ItemCategory,
    },
    {
      label: "Lifting & moving",
      value: "LIFTING_MOVING" as ItemCategory,
    },
    {
      label: "Cleaning equipment",
      value: "CLEANING_EQUIPMENT" as ItemCategory,
    },
    {
      label: "Outdoor equipment",
      value: "OUTDOOR_EQUIPMENT" as ItemCategory,
    },
    {
      label: "Safety equipment",
      value: "SAFETY_EQUIPMENT" as ItemCategory,
    },
    {
      label: "Other",
      value: "OTHER" as ItemCategory,
    },
  ];

const CONDITION_OPTIONS: {
  label: string;
  value: ItemCondition;
}[] = [
    {
      label: "New / unused",
      value: "NEW_UNUSED" as ItemCondition,
    },
    {
      label: "Lightly used",
      value: "LIGHTLY_USED" as ItemCondition,
    },
    {
      label: "Serviceable",
      value: "SERVICEABLE" as ItemCondition,
    },
    {
      label: "Worn",
      value: "WORN" as ItemCondition,
    },
    {
      label: "Damaged",
      value: "DAMAGED" as ItemCondition,
    },
  ];

function parseOptionalAmount(
  value: string,
): number | null {
  const trimmed = value.trim();

  if (!trimmed) {
    return null;
  }

  const amount = Number(trimmed);

  if (!Number.isFinite(amount)) {
    throw new Error(
      "Estimated value must be a valid number.",
    );
  }

  return amount;
}

function parseRequiredAmount(
  value: string,
): number {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new Error(
      "Enter a daily rental fee.",
    );
  }

  const amount = Number(trimmed);

  if (!Number.isFinite(amount)) {
    throw new Error(
      "Daily rental fee must be a valid number.",
    );
  }

  return amount;
}

export default function AddItemScreen() {
  const [title, setTitle] = useState("");
  const [description, setDescription] =
    useState("");

  const [category, setCategory] =
    useState<ItemCategory>(DEFAULT_CATEGORY);

  const [condition, setCondition] =
    useState<ItemCondition>(DEFAULT_CONDITION);

  const [estimatedValue, setEstimatedValue] =
    useState("");

  const [rentalFeePerDay, setRentalFeePerDay] =
    useState("");

  const [saving, setSaving] = useState(false);

  const [selectedImage, setSelectedImage] =
    useState<ImagePicker.ImagePickerAsset | null>(null);

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setCategory(DEFAULT_CATEGORY);
    setCondition(DEFAULT_CONDITION);
    setEstimatedValue("");
    setRentalFeePerDay("");
    setSelectedImage(null);
  };

  const pickImage = async () => {
    try {
      const result =
        await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsEditing: false,
          quality: 0.8,
        });

      if (result.canceled) {
        console.info("[ItemPhoto] Image selection canceled");
        return;
      }

      const image = result.assets?.[0];

      if (!image) {
        throw new Error(
          "The selected image could not be loaded.",
        );
      }

      console.info("[ItemPhoto] ✓ Image selected");

      setSelectedImage(image);
    } catch (cause) {
      console.error(
        "[ItemPhoto] Image picker failed",
        cause,
      );

      Alert.alert(
        "Could not select image",
        cause instanceof Error
          ? cause.message
          : "The image picker could not be opened.",
      );
    }
  };

  const handleCreateListing = async () => {
    if (saving) {
      return;
    }

    setSaving(true);

    try {
      const itemId = await createCurrentUserItem({
        title,
        description,
        category,
        condition,
        estimatedValue:
          parseOptionalAmount(estimatedValue),
        rentalFeePerDay:
          parseRequiredAmount(rentalFeePerDay),
        photoPaths: [],
      });

      if (selectedImage) {
        try {
          const photoPath =
            await uploadCurrentUserItemPhoto(
              itemId,
              selectedImage.uri,
              selectedImage.mimeType,
            );

          await saveCurrentUserItemPhotoPaths(
            itemId,
            [photoPath],
          );

          console.info(
            "[ItemCreate] ✓ Listing photo saved",
          );
        } catch (photoError) {
          console.warn(
            "[ItemCreate] Listing created, but photo upload failed.",
            photoError,
          );

          resetForm();

          Alert.alert(
            "Listing created without photo",
            "The listing was saved, but its photo could not be uploaded.",
            [
              {
                text: "OK",
                onPress: () => {
                  router.replace(
                    "/(tabs)/profile" as Href,
                  );
                },
              },
            ],
          );

          return;
        }
      }

      resetForm();

      console.info(
        "[ItemCreate] Opening profile listings…",
      );

      router.replace("/(tabs)/profile" as Href);
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "The listing could not be created.";

      Alert.alert(
        "Could not create listing",
        message,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>
            Add a Listing
          </Text>

          <Text style={styles.subtitle}>
            Share a tool with your community.
          </Text>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons
            name="construct-outline"
            size={26}
            color={COLORS.sharedBlue}
          />
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>
          Item name
        </Text>

        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Example: Cordless drill"
          placeholderTextColor={COLORS.subtitle}
          style={styles.input}
          maxLength={100}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>
          Description
        </Text>

        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Describe the item and anything borrowers should know."
          placeholderTextColor={COLORS.subtitle}
          style={[
            styles.input,
            styles.descriptionInput,
          ]}
          multiline
          textAlignVertical="top"
          maxLength={1000}
        />

        <Text style={styles.characterCount}>
          {description.length}/1000
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>
          Category
        </Text>

        <View style={styles.optionContainer}>
          {CATEGORY_OPTIONS.map((option) => {
            const selected =
              category === option.value;

            return (
              <Pressable
                key={option.label}
                onPress={() => {
                  setCategory(option.value);
                }}
                style={[
                  styles.option,
                  selected &&
                  styles.optionSelected,
                ]}
              >
                <Text
                  style={[
                    styles.optionText,
                    selected &&
                    styles.optionTextSelected,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>
          Condition
        </Text>

        <View style={styles.optionContainer}>
          {CONDITION_OPTIONS.map((option) => {
            const selected =
              condition === option.value;

            return (
              <Pressable
                key={option.label}
                onPress={() => {
                  setCondition(option.value);
                }}
                style={[
                  styles.option,
                  selected &&
                  styles.optionSelected,
                ]}
              >
                <Text
                  style={[
                    styles.optionText,
                    selected &&
                    styles.optionTextSelected,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.priceRow}>
        <View style={styles.priceField}>
          <Text style={styles.label}>
            Estimated value
          </Text>

          <View style={styles.moneyInput}>
            <Text style={styles.currency}>
              $
            </Text>

            <TextInput
              value={estimatedValue}
              onChangeText={setEstimatedValue}
              placeholder="Optional"
              placeholderTextColor={
                COLORS.subtitle
              }
              keyboardType="decimal-pad"
              style={styles.moneyTextInput}
            />
          </View>
        </View>

        <View style={styles.priceField}>
          <Text style={styles.label}>
            Daily fee
          </Text>

          <View style={styles.moneyInput}>
            <Text style={styles.currency}>
              $
            </Text>

            <TextInput
              value={rentalFeePerDay}
              onChangeText={setRentalFeePerDay}
              placeholder="0.00"
              placeholderTextColor={
                COLORS.subtitle
              }
              keyboardType="decimal-pad"
              style={styles.moneyTextInput}
            />
          </View>
        </View>
      </View>

      <Pressable
        onPress={pickImage}
        style={({ pressed }) => [
          styles.photoPlaceholder,
          pressed && styles.photoPlaceholderPressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel="Select an item photo"
      >
        {selectedImage ? (
          <>
            <Image
              source={{ uri: selectedImage.uri }}
              style={styles.photoPreview}
            />

            <Text style={styles.photoTitle}>
              Change photo
            </Text>
          </>
        ) : (
          <>
            <Ionicons
              name="images-outline"
              size={32}
              color={COLORS.subtitle}
            />

            <Text style={styles.photoTitle}>
              Add item photo
            </Text>

            <Text style={styles.photoText}>
              Select one image for this listing.
            </Text>
          </>
        )}
      </Pressable>

      <Pressable
        onPress={() => {
          void handleCreateListing();
        }}
        disabled={saving}
        style={[
          styles.submitButton,
          saving &&
          styles.submitButtonDisabled,
        ]}
      >
        {saving ? (
          <ActivityIndicator
            color={COLORS.white}
          />
        ) : (
          <>
            <Ionicons
              name="add-circle-outline"
              size={21}
              color={COLORS.white}
            />

            <Text style={styles.submitText}>
              Create listing
            </Text>
          </>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  content: {
    paddingTop: 54,
    paddingHorizontal: 24,
    paddingBottom: 48,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 32,
  },

  title: {
    color: COLORS.white,
    fontSize: 28,
    fontWeight: "800",
  },

  subtitle: {
    color: COLORS.subtitle,
    fontSize: 14,
    marginTop: 5,
  },

  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.mutedBackground,
    alignItems: "center",
    justifyContent: "center",
  },

  section: {
    marginBottom: 24,
  },

  label: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "700",
    marginBottom: 9,
  },

  input: {
    color: COLORS.white,
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.divider,
    borderRadius: 12,
    paddingHorizontal: 15,
    paddingVertical: 14,
    fontSize: 15,
  },

  descriptionInput: {
    minHeight: 120,
  },

  characterCount: {
    color: COLORS.subtitle,
    fontSize: 12,
    textAlign: "right",
    marginTop: 6,
  },

  optionContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
  },

  option: {
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.divider,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },

  optionSelected: {
    backgroundColor: COLORS.sharedBlue,
    borderColor: COLORS.sharedBlue,
  },

  optionText: {
    color: COLORS.subtitle,
    fontSize: 13,
    fontWeight: "600",
  },

  optionTextSelected: {
    color: COLORS.white,
  },

  priceRow: {
    flexDirection: "row",
    gap: 14,
    marginBottom: 24,
  },

  priceField: {
    flex: 1,
  },

  moneyInput: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.divider,
    borderRadius: 12,
    paddingHorizontal: 14,
  },

  currency: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "700",
    marginRight: 5,
  },

  moneyTextInput: {
    flex: 1,
    color: COLORS.white,
    fontSize: 15,
    paddingVertical: 14,
  },

  photoPlaceholder: {
    alignItems: "center",
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.divider,
    borderRadius: 15,
    padding: 24,
    marginBottom: 28,
  },

  photoPlaceholderPressed: {
    opacity: 0.65,
  },

  photoPreview: {
    width: "100%",
    aspectRatio: 4 / 3,
    borderRadius: 12,
  },

  photoTitle: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "700",
    marginTop: 10,
  },

  photoText: {
    color: COLORS.subtitle,
    fontSize: 13,
    textAlign: "center",
    marginTop: 5,
  },

  submitButton: {
    minHeight: 52,
    backgroundColor: COLORS.sharedBlue,
    borderRadius: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },

  submitButtonDisabled: {
    opacity: 0.65,
  },

  submitText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: "800",
  },
});