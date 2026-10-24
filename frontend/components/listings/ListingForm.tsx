import CustomButton from "@/components/CustomButton";
import CustomInput from "@/components/CustomInput";
import { COLORS } from "@/constants/colors";
import {
  LISTING_CATEGORIES,
  LISTING_CONDITIONS,
} from "@/constants/listings";
import type {
  ListingDraft,
  Listing,
  LocalListingImage,
} from "@/types/listing";
import { useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import ListingPhotoPicker from "./ListingPhotoPicker";
import AvailabilityCalendar from "./AvailabilityCalendar";

const initialDraft: ListingDraft = {
  title: "",
  category: "",
  description: "",
  condition: "Good",
  ratePerDay: "",
  deposit: "",
  lockerOnly: false,
};

export default function ListingForm({
  publishing,
  onPublish,
  initialListing,
}: {
  initialListing?: Listing;
  publishing: boolean;
  onPublish: (
    draft: ListingDraft,
    images: LocalListingImage[],
    blockedDates?: { startDate: string; endDate: string }[],
  ) => Promise<void>;
}) {
  const [draft, setDraft] =
    useState<ListingDraft>(initialListing ? {
      title: initialListing.title, description: initialListing.description,
      category: initialListing.category, condition: initialListing.condition,
      ratePerDay: String(initialListing.ratePerDay), deposit: initialListing.deposit === null ? "" : String(initialListing.deposit),
      lockerOnly: initialListing.lockerOnly,
    } : initialDraft);

  const [images, setImages] =
    useState<LocalListingImage[]>(initialListing?.imageUrls.map(uri => ({ uri, storageUrl: uri })) ?? []);
  const [blockedDates, setBlockedDates] = useState(initialListing?.unavailableDateRanges?.filter(range => range.status === "blocked").map(({ startDate, endDate }) => ({ startDate, endDate })) ?? []);
  const [selectedDates, setSelectedDates] = useState<{ startDate: string; endDate: string } | null>(null);

  const set = <
    K extends keyof ListingDraft,
  >(
    field: K,
    value: ListingDraft[K],
  ) =>
    !publishing && setDraft((current) => ({
      ...current,
      [field]: value,
    }));

  return (
    <View style={styles.form}>
      <ListingPhotoPicker
        images={images}
        onChange={setImages}
        disabled={publishing}
      />

      <FieldLabel text="Item name" />

      <CustomInput
        placeholder="e.g. Cordless drill set"
        value={draft.title}
        onChangeText={(value) =>
          set("title", value)
        }
        maxLength={80}
        editable={!publishing}
      />

      <FieldLabel text="Category" />

      <View style={styles.chips}>
        {LISTING_CATEGORIES.map(
          (category) => (
            <Choice
              key={category.value}
              label={category.label}
              selected={
                draft.category ===
                category.value
              }
              onPress={() =>
                set(
                  "category",
                  category.value,
                )
              }
            />
          ),
        )}
      </View>

      <FieldLabel text="Description" />

      <CustomInput
        placeholder="Describe what is included and anything borrowers should know…"
        value={draft.description}
        onChangeText={(value) =>
          set("description", value)
        }
        maxLength={1000}
        multiline
        numberOfLines={5}
        style={styles.description}
        editable={!publishing}
      />

      <FieldLabel text="Condition" />

      <View style={styles.chips}>
        {LISTING_CONDITIONS.map(
          (condition) => (
            <Choice
              key={condition}
              label={condition}
              selected={
                draft.condition ===
                condition
              }
              onPress={() =>
                set(
                  "condition",
                  condition,
                )
              }
            />
          ),
        )}
      </View>

      <View style={styles.priceRow}>
        <View style={styles.priceField}>
          <FieldLabel text="Rate per day (USD)" />

          <CustomInput
            placeholder="0.00"
            value={draft.ratePerDay}
            onChangeText={(value) =>
              set(
                "ratePerDay",
                value.replace(
                  /[^0-9.]/g,
                  "",
                ),
              )
            }
            keyboardType="decimal-pad"
            editable={!publishing}
          />
        </View>

        <View style={styles.priceField}>
          <FieldLabel text="Deposit (optional)" />

          <CustomInput
            placeholder="0.00"
            value={draft.deposit}
            onChangeText={(value) =>
              set(
                "deposit",
                value.replace(
                  /[^0-9.]/g,
                  "",
                ),
              )
            }
            keyboardType="decimal-pad"
            editable={!publishing}
          />
        </View>
      </View>

      <FieldLabel text="Locker requirement" />

      <Pressable
        onPress={() =>
          set("lockerOnly", false)
        }
        style={[
          styles.pickup,
          !draft.lockerOnly &&
            styles.pickupSelected,
        ]}
      >
        <View
          style={[
            styles.radio,
            !draft.lockerOnly &&
              styles.radioSelected,
          ]}
        >
          {!draft.lockerOnly && (
            <View
              style={styles.radioDot}
            />
          )}
        </View>

        <View style={styles.pickupCopy}>
          <Text
            style={styles.pickupTitle}
          >
            Borrower Choice
          </Text>

          <Text
            style={
              styles.pickupDescription
            }
          >
            The borrower can choose
            either in-person pickup or
            Smart Locker when making
            the reservation.
          </Text>
        </View>
      </Pressable>

      <Pressable
        onPress={() =>
          set("lockerOnly", true)
        }
        style={[
          styles.pickup,
          draft.lockerOnly &&
            styles.pickupSelected,
        ]}
      >
        <View
          style={[
            styles.radio,
            draft.lockerOnly &&
              styles.radioSelected,
          ]}
        >
          {draft.lockerOnly && (
            <View
              style={styles.radioDot}
            />
          )}
        </View>

        <View style={styles.pickupCopy}>
          <Text
            style={styles.pickupTitle}
          >
            Smart Locker Only
          </Text>

          <Text
            style={
              styles.pickupDescription
            }
          >
            This listing must use a
            SharedShed Smart Locker for
            pickup and return.
          </Text>
        </View>
      </Pressable>

      {draft.lockerOnly && (
        <View style={styles.notice}>
          <Text
            style={styles.noticeTitle}
          >
            Smart Locker required
          </Text>

          <Text
            style={styles.noticeText}
          >
            Borrowers will not be able
            to choose in-person pickup
            for this listing.
          </Text>
        </View>
      )}

      {initialListing && <View style={styles.form}>
        <FieldLabel text="Unavailable dates" />
        <Text style={styles.noticeText}>Existing requests and reservation dates stay reserved. Add or remove your own unavailable dates below.</Text>
        <AvailabilityCalendar unavailableRanges={[
          ...(initialListing.unavailableDateRanges ?? []).filter(range => range.status !== "blocked"),
          ...blockedDates.map((range, index) => ({ ...range, reservationId: `block-${index}`, status: "blocked" as const })),
        ]} value={selectedDates} onChange={value => { if (!publishing) setSelectedDates(value); }} />
        <CustomButton title="Add unavailable dates" disabled={publishing || !selectedDates?.endDate || blockedDates.length >= 100}
          onPress={() => { if (selectedDates?.endDate) { setBlockedDates(current => [...current, selectedDates]); setSelectedDates(null); } }} />
        {blockedDates.map((range, index) => <Pressable key={`${range.startDate}-${range.endDate}-${index}`} disabled={publishing}
          accessibilityLabel={`Remove unavailable dates ${range.startDate} through ${range.endDate}`}
          onPress={() => setBlockedDates(current => current.filter((_, position) => position !== index))}>
          <Text style={styles.noticeText}>{range.startDate} through {range.endDate} · Remove</Text>
        </Pressable>)}
        <Text style={styles.noticeText}>New details and prices apply to new requests. Existing transaction terms and photos are preserved.</Text>
      </View>}
      <CustomButton
        title={initialListing ? "Save Changes" : "Publish Listing"}
        loading={publishing}
        onPress={() =>
          void onPublish(
            draft,
            images,
            blockedDates,
          )
        }
      />
    </View>
  );
}

function FieldLabel({
  text,
}: {
  text: string;
}) {
  return (
    <Text style={styles.label}>
      {text}
    </Text>
  );
}

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        selected &&
          styles.chipSelected,
      ]}
    >
      <Text
        style={[
          styles.chipText,
          selected &&
            styles.chipTextSelected,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 12,
  },

  label: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "700",
    marginTop: 9,
  },

  description: {
    minHeight: 120,
    textAlignVertical: "top",
  },

  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
    marginBottom: 4,
  },

  chip: {
    borderWidth: 1,
    borderColor:
      COLORS.inputBorder,
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },

  chipSelected: {
    backgroundColor:
      COLORS.sharedBlue,
    borderColor:
      COLORS.sharedBlue,
  },

  chipText: {
    color: COLORS.subtitle,
    fontWeight: "600",
  },

  chipTextSelected: {
    color: COLORS.buttonText,
  },

  priceRow: {
    flexDirection: "row",
    gap: 12,
  },

  priceField: {
    flex: 1,
  },

  pickup: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderWidth: 1,
    borderColor:
      COLORS.inputBorder,
    borderRadius: 14,
    backgroundColor:
      COLORS.cardBackground,
  },

  pickupSelected: {
    borderColor:
      COLORS.sharedBlue,
  },

  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor:
      COLORS.subtitle,
    alignItems: "center",
    justifyContent: "center",
  },

  radioSelected: {
    borderColor:
      COLORS.sharedBlue,
  },

  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor:
      COLORS.sharedBlue,
  },

  pickupCopy: {
    flex: 1,
    marginLeft: 11,
  },

  pickupTitle: {
    color: COLORS.white,
    fontWeight: "700",
  },

  pickupDescription: {
    color: COLORS.subtitle,
    fontSize: 12,
    marginTop: 3,
    lineHeight: 17,
  },

  notice: {
    borderRadius: 13,
    padding: 14,
    backgroundColor:
      "#2D2915",
    borderWidth: 1,
    borderColor:
      "#625A29",
  },

  noticeTitle: {
    color: COLORS.shedYellow,
    fontWeight: "800",
  },

  noticeText: {
    color: COLORS.white,
    fontSize: 13,
    marginTop: 4,
    lineHeight: 18,
  },
});
