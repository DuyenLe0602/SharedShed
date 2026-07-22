import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable } from "react-native";
import CustomInput from "@/components/CustomInput";
import { COLORS } from "@/constants/colors";

type Props = React.ComponentProps<typeof CustomInput>;

export default function PasswordInput(props: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <CustomInput
      {...props}
      secureTextEntry={!visible}
      autoCapitalize="none"
      autoCorrect={false}
      rightElement={
        <Pressable
          onPress={() => setVisible((current) => !current)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={visible ? "Hide password" : "Show password"}
        >
          <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={22} color={COLORS.subtitle} />
        </Pressable>
      }
    />
  );
}
