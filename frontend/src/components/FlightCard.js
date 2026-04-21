import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "../theme/colors";

export default function FlightCard({ flight, selected, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        selected && styles.selectedCard,
        pressed && styles.pressedCard,
      ]}
    >
      <View style={styles.topRow}>
        <View>
          <Text style={styles.flightCode}>{flight.flightCode}</Text>
          <Text style={styles.airline}>{flight.airline}</Text>
        </View>
        <View
          style={[
            styles.badge,
            flight.status === "DELAYED" && styles.delayBadge,
          ]}
        >
          <Text style={styles.badgeText}>{flight.status}</Text>
        </View>
      </View>

      <View style={styles.routeRow}>
        <View>
          <Text style={styles.city}>{flight.fromCity}</Text>
          <Text style={styles.code}>{flight.fromCode}</Text>
        </View>
        <View style={styles.routeLine} />
        <View style={{ alignItems: "flex-end" }}>
          <Text style={styles.city}>{flight.toCity}</Text>
          <Text style={styles.code}>{flight.toCode}</Text>
        </View>
      </View>

      <View style={styles.infoRow}>
        <View>
          <Text style={styles.infoLabel}>Khởi hành</Text>
          <Text style={styles.infoValue}>{flight.departureTime}</Text>
        </View>
        <View>
          <Text style={styles.infoLabel}>Hạ cánh</Text>
          <Text style={styles.infoValue}>{flight.arrivalTime}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={styles.infoLabel}>Ghế còn lại</Text>
          <Text style={styles.infoValue}>{flight.seatsLeft}</Text>
        </View>
      </View>

      <View style={styles.bottomRow}>
        <Text style={styles.price}>
          {flight.price.toLocaleString("vi-VN")} đ
        </Text>
        <Text style={styles.action}>
          {selected ? "Đang chọn" : "Chọn chuyến"}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
  },
  selectedCard: {
    borderColor: colors.accent,
    shadowColor: colors.accent,
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 4,
  },
  pressedCard: {
    transform: [{ scale: 0.99 }],
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    alignItems: "flex-start",
  },
  flightCode: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  airline: {
    color: colors.muted,
    marginTop: 4,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(72, 202, 228, 0.14)",
  },
  delayBadge: {
    backgroundColor: "rgba(251, 113, 133, 0.14)",
  },
  badgeText: {
    color: colors.text,
    fontSize: 11,
    fontWeight: "700",
  },
  routeRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 18,
    gap: 10,
  },
  city: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
  },
  code: {
    color: colors.muted,
    marginTop: 4,
    fontSize: 12,
  },
  routeLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
    marginHorizontal: 8,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 18,
  },
  infoLabel: {
    color: colors.muted,
    fontSize: 12,
  },
  infoValue: {
    color: colors.text,
    marginTop: 4,
    fontWeight: "700",
  },
  bottomRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 18,
  },
  price: {
    color: colors.accent,
    fontSize: 18,
    fontWeight: "800",
  },
  action: {
    color: colors.text,
    fontWeight: "700",
  },
});
