import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";

import { COLORS } from "@/constants/colors";

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,

        tabBarStyle: {
          backgroundColor: COLORS.tabBar,
          borderTopColor: COLORS.tabBorder,
          height: 70,
        },

        tabBarActiveTintColor: COLORS.sharedBlue,
        tabBarInactiveTintColor: COLORS.tabInactive,

        tabBarLabelStyle: {
          fontSize: 12,
          marginBottom: 8,
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: "Home",
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="home"
              size={size}
              color={typeof color === "string" ? color : COLORS.white}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="add"
        options={{
          title: "Add",
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="add-circle"
              size={size}
              color={typeof color === "string" ? color : COLORS.white}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="request"
        options={{
          title: "Requests",
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="cube"
              size={size}
              color={typeof color === "string" ? color : COLORS.white}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="messages"
        options={{
          title: "Messages",
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="chatbubbles"
              size={size}
              color={typeof color === "string" ? color : COLORS.white}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="person"
              size={size}
              color={typeof color === "string" ? color : COLORS.white}
            />
          ),
        }}
      />
    </Tabs>
  );
}
