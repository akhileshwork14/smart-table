import React, { useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { api, errMsg } from '../api';
import { usePoll } from '../hooks';
import type { SessionUser, TableRow } from '../types';
import { Btn, Card, Empty, ErrorBox, Pill, Title } from '../ui';
import { c, ledColor } from '../theme';

export function Tables({ user }: { user: SessionUser }) {
  const { data, error, reload, loading } = usePoll(() => api.get<TableRow[]>('/tables'), 4000);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const canClose = user.role === 'COUNTER' || user.role === 'MANAGER';
  const rows = (data ?? []).filter((t) => t.isActive);

  function close(t: TableRow) {
    Alert.alert(`Close ${t.label}?`, 'This ends the customer session and frees the table.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Close table', style: 'destructive', onPress: async () => {
        setBusy(t.id); setErr(null);
        try { await api.post(`/sessions/${t.sessionId}/close`); await reload(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(null); }
      } },
    ]);
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><Title>Tables</Title><ErrorBox text={err ?? error} /></View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4 }} refreshControl={<RefreshControl refreshing={false} onRefresh={reload} />}>
        {!loading && rows.length === 0 && <Empty text="No tables." />}
        {rows.map((t) => (
          <Card key={t.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: ledColor[t.led] ?? c.muted, marginRight: 10 }} />
                <Text style={{ fontWeight: '800', fontSize: 16 }}>{t.label}</Text>
              </View>
              <Pill text={t.state} color={t.state === 'OCCUPIED' ? c.warn : c.ok} />
            </View>
            <Text style={{ color: c.muted, fontSize: 12, marginTop: 4 }}>Seats {t.capacity}{t.assignmentType ? ` · ${t.assignmentType.toLowerCase()} assignment` : ''}</Text>
            {canClose && t.sessionId && (
              <View style={{ marginTop: 8 }}><Btn title="Close table" kind="ghost" busy={busy === t.id} onPress={() => close(t)} /></View>
            )}
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}
