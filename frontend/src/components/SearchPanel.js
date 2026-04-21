import React from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { colors } from "../theme/colors";

function Field({
  label,
  value,
  placeholder,
  onChangeText,
  keyboardType = "default",
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        autoCapitalize="words"
        placeholder={placeholder}
        placeholderTextColor="rgba(245, 247, 251, 0.35)"
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        style={styles.input}
      />
    </View>
  );
}

export default function SearchPanel({ criteria, loading, onChange, onSearch }) {
  const update = (key, value) =>
    onChange((current) => ({ ...current, [key]: value }));

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Tìm chuyến bay</Text>
      <Text style={styles.description}>
        Lọc theo điểm đi, điểm đến và ngày bay để lấy danh sách từ backend.
      </Text>

      <Field
        label="Điểm đi"
        placeholder="Ví dụ: Ha Noi"
        value={criteria.from}
        onChangeText={(value) => update("from", value)}
      />
      <Field
        label="Điểm đến"
        placeholder="Ví dụ: Da Nang"
        value={criteria.to}
        onChangeText={(value) => update("to", value)}
      />
      <Field
        label="Ngày bay"
        placeholder="YYYY-MM-DD"
        value={criteria.date}
        onChangeText={(value) => update("date", value)}
      />

      <Pressable
        onPress={onSearch}
        style={({ pressed }) => [
          styles.button,
          pressed && styles.pressedButton,
        ]}
      >
        <Text style={styles.buttonText}>
          {loading ? "Đang tìm..." : "Tìm chuyến bay"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 28,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "800",
  },
  description: {
    color: colors.muted,
    marginTop: 8,
    marginBottom: 16,
    lineHeight: 20,
  },
  field: {
    marginBottom: 12,
  },
  label: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 8,
  },
  input: {
    minHeight: 50,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.text,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  button: {
    marginTop: 6,
    backgroundColor: colors.accent,
    borderRadius: 18,
    alignItems: "center",
    paddingVertical: 14,
  },
  pressedButton: {
    opacity: 0.92,
  },
  buttonText: {
    color: colors.background,
    fontWeight: "800",
    fontSize: 15,
  },
});
