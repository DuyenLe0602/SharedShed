import Ionicons from "@expo/vector-icons/Ionicons";
import { COLORS } from "@/constants/colors";
import type { LocalListingImage } from "@/types/listing";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

export default function ListingPhotoPicker({ images, onChange, disabled }: { images: LocalListingImage[]; onChange: (images: LocalListingImage[]) => void; disabled?: boolean }) {
  const addAsset = (asset: ImagePicker.ImagePickerAsset) => onChange([...images, { uri: asset.uri, mimeType: asset.mimeType }].slice(0, 5));
  const chooseFromLibrary = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return Alert.alert("Photo access needed", "Allow SharedShed to access your photos to add an item image.");
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [4, 3], quality: 0.8 });
    if (!result.canceled) addAsset(result.assets[0]);
  };
  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return Alert.alert("Camera access needed", "Allow SharedShed to use your camera to photograph an item.");
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [4, 3], quality: 0.8 });
    if (!result.canceled) addAsset(result.assets[0]);
  };
  return (
    <View>
      <Text style={styles.label}>Photos</Text>
      <Text style={styles.help}>Add a clear photo of the item. Up to 5 photos are supported.</Text>
      {images.length > 0 && <ScrollView horizontal contentContainerStyle={styles.previews} showsHorizontalScrollIndicator={false}>
        {images.map((image, index) => <View key={`${image.uri}-${index}`}><Image source={{ uri: image.uri }} style={styles.preview} contentFit="cover" /><Pressable disabled={disabled} onPress={() => onChange(images.filter((_, position) => position !== index))} style={styles.remove} accessibilityLabel={`Remove photo ${index + 1}`}><Ionicons name="close" size={17} color={COLORS.white} /></Pressable></View>)}
      </ScrollView>}
      <View style={styles.actions}>
        <Pressable disabled={disabled || images.length >= 5} onPress={() => void takePhoto()} style={styles.action}><Ionicons name="camera-outline" size={21} color={COLORS.sharedBlue} /><Text style={styles.actionText}>Take Photo</Text></Pressable>
        <Pressable disabled={disabled || images.length >= 5} onPress={() => void chooseFromLibrary()} style={styles.action}><Ionicons name="images-outline" size={21} color={COLORS.sharedBlue} /><Text style={styles.actionText}>Choose Photo</Text></Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: COLORS.white, fontSize: 15, fontWeight: "700" }, help: { color: COLORS.subtitle, fontSize: 13, marginTop: 5, lineHeight: 18 },
  previews: { gap: 12, paddingVertical: 14 }, preview: { width: 150, height: 112, borderRadius: 14, backgroundColor: COLORS.mutedBackground },
  remove: { position: "absolute", right: 6, top: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: "rgba(0,0,0,0.75)", alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", gap: 10, marginTop: 14 }, action: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, padding: 13, borderRadius: 12, borderWidth: 1, borderColor: COLORS.inputBorder, backgroundColor: COLORS.cardBackground }, actionText: { color: COLORS.white, fontSize: 13, fontWeight: "700" },
});
