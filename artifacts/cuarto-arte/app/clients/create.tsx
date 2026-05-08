import { Feather } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";

import {
  useCreateClient,
  useUpdateClient,
  useGetClient,
} from "@workspace/api-client-react";

import Colors from "@/constants/colors";

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function Input({
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: any;
  multiline?: boolean;
}) {
  return (
    <TextInput
      style={[
        styles.input,
        multiline && {
          height: 90,
          textAlignVertical: "top",
        },
      ]}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={Colors.textSecondary}
      keyboardType={keyboardType}
      multiline={multiline}
    />
  );
}

export default function CreateClientScreen() {
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();

  const isEditing = !!editId;
  const clientId = editId ? Number(editId) : 0;

  const { data: existingClient } = useGetClient(clientId, {
    query: {
      queryKey: [`/api/clients/${clientId}`],
      enabled: isEditing,
    },
  });

  const createClient = useCreateClient();
  const updateClient = useUpdateClient();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!existingClient || !isEditing) return;

    setName(existingClient.name ?? "");
    setPhone(existingClient.phone ?? "");
    setEmail(existingClient.email ?? "");
    setAddress(existingClient.address ?? "");
    setNotes(existingClient.notes ?? "");
  }, [existingClient, isEditing]);

  const handleSave = async () => {
    if (!name.trim() || !phone.trim()) {
      Alert.alert("Error", "El nombre y teléfono son obligatorios");
      return;
    }

    setSaving(true);

    try {
      const payload = {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        address: address.trim() || null,
        notes: notes.trim() || null,
      };

      if (isEditing) {
        await updateClient.mutateAsync({
          id: clientId,
          data: payload,
        });
      } else {
        await createClient.mutateAsync({
          data: payload,
        });
      }

      await queryClient.invalidateQueries({
        queryKey: ["/api/clients"],
      });

      if (isEditing) {
        await queryClient.invalidateQueries({
          queryKey: [`/api/clients/${clientId}`],
        });
      }

      router.back();
    } catch (error: any) {
      Alert.alert("Error", error?.message ?? "No se pudo guardar el cliente");
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        style={styles.container}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 16,
          paddingBottom: (Platform.OS === "web" ? 34 : insets.bottom + 20) + 60,
        }}
      >
        <Field label="Nombre *">
          <Input value={name} onChangeText={setName} placeholder="Juan Pérez" />
        </Field>

        <Field label="Teléfono *">
          <Input
            value={phone}
            onChangeText={setPhone}
            placeholder="+52 81 1234 5678"
            keyboardType="phone-pad"
          />
        </Field>

        <Field label="Correo electrónico">
          <Input
            value={email}
            onChangeText={setEmail}
            placeholder="correo@ejemplo.com"
            keyboardType="email-address"
          />
        </Field>

        <Field label="Dirección">
          <Input
            value={address}
            onChangeText={setAddress}
            placeholder="Calle, colonia, ciudad"
          />
        </Field>

        <Field label="Notas">
          <Input
            value={notes}
            onChangeText={setNotes}
            placeholder="Información adicional..."
            multiline
          />
        </Field>

        <Pressable
          style={[styles.saveBtn, saving && { opacity: 0.7 }]}
          onPress={handleSave}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color={Colors.dark} />
          ) : (
            <>
              <Feather name="check" size={18} color={Colors.dark} />
              <Text style={styles.saveBtnText}>
                {isEditing ? "Guardar Cambios" : "Agregar Cliente"}
              </Text>
            </>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.dark,
  },

  field: {
    marginBottom: 16,
  },

  label: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: Colors.textSecondary,
    marginBottom: 8,
  },

  input: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    color: Colors.textPrimary,
    borderWidth: 1,
    borderColor: Colors.border,
  },

  saveBtn: {
    marginTop: 10,
    backgroundColor: Colors.primary,
    borderRadius: 14,
    paddingVertical: 16,
    justifyContent: "center",
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },

  saveBtnText: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    color: Colors.dark,
  },
});
