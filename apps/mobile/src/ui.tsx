import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { c } from './theme';

export function Btn({ title, onPress, kind = 'primary', disabled, busy }: {
  title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger' | 'ok'; disabled?: boolean; busy?: boolean;
}) {
  const bg = kind === 'primary' ? c.brand : kind === 'danger' ? c.bad : kind === 'ok' ? c.ok : 'transparent';
  const fg = kind === 'ghost' ? c.ink : '#fff';
  return (
    <Pressable onPress={onPress} disabled={disabled || busy}
      style={[s.btn, { backgroundColor: bg, opacity: disabled || busy ? 0.5 : 1 }, kind === 'ghost' && { borderWidth: 1, borderColor: c.line }]}>
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}
export const Field = (p: TextInputProps & { label: string }) => (
  <View style={{ marginBottom: 12 }}>
    <Text style={s.label}>{p.label}</Text>
    <TextInput placeholderTextColor={c.muted} autoCapitalize="none" autoCorrect={false} {...p} style={[s.input, p.style]} />
  </View>
);
export const Card = ({ children, style }: { children: React.ReactNode; style?: object }) => <View style={[s.card, style]}>{children}</View>;
export const Pill = ({ text, color }: { text: string; color: string }) => (
  <View style={[s.pill, { backgroundColor: color + '22' }]}><Text style={{ color, fontWeight: '700', fontSize: 11 }}>{text}</Text></View>
);
export const ErrorBox = ({ text }: { text: string | null }) => text ? <View style={s.err}><Text style={{ color: c.bad }}>{text}</Text></View> : null;
export const Empty = ({ text }: { text: string }) => <Text style={{ color: c.muted, textAlign: 'center', padding: 32 }}>{text}</Text>;
export const Title = ({ children }: { children: React.ReactNode }) => <Text style={s.title}>{children}</Text>;

const s = StyleSheet.create({
  btn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  btnText: { fontWeight: '700', fontSize: 15 },
  label: { fontSize: 12, color: c.muted, marginBottom: 4, fontWeight: '600' },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: c.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: c.ink },
  card: { backgroundColor: c.card, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: c.line },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, alignSelf: 'flex-start' },
  err: { backgroundColor: '#fee2e2', padding: 10, borderRadius: 10, marginBottom: 10 },
  title: { fontSize: 22, fontWeight: '800', color: c.ink, marginBottom: 12 },
});
