import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { api, errMsg, getApiUrl } from '../api';
import type { SessionUser } from '../types';
import { Btn, Card, ErrorBox, Title } from '../ui';
import { c } from '../theme';

const OPTIONS = [
  ['AVAILABLE', 'Available'], ['BUSY', 'Busy'], ['ON_BREAK', 'On break'], ['OFFLINE', 'Offline'],
] as const;

export function Me({ user, onLogout }: { user: SessionUser; onLogout: () => void }) {
  const [status, setStatus] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function set(s: string) {
    setBusy(true); setErr(null);
    try { await api.patch('/me/availability', { status: s }); setStatus(s); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <Title>Me</Title>
      <Card>
        <Text style={{ fontWeight: '800', fontSize: 18 }}>{user.fullName}</Text>
        <Text style={{ color: c.muted }}>{user.role === 'COUNTER' ? 'Owner' : user.role.charAt(0) + user.role.slice(1).toLowerCase()}</Text>
        <Text style={{ color: c.muted, fontSize: 12, marginTop: 6 }}>Server: {getApiUrl()}</Text>
      </Card>
      {user.role === 'WAITER' && (
        <Card>
          <Text style={{ fontWeight: '800', marginBottom: 4 }}>My availability</Text>
          <Text style={{ color: c.muted, fontSize: 12, marginBottom: 10 }}>New tables are assigned only to waiters who are Available.</Text>
          <ErrorBox text={err} />
          <View style={{ gap: 8 }}>
            {OPTIONS.map(([v, l]) => (
              <Btn key={v} title={status === v ? `✓ ${l}` : l} kind={status === v ? 'primary' : 'ghost'} busy={busy} onPress={() => set(v)} />
            ))}
          </View>
        </Card>
      )}
      <Btn title="Sign out" kind="ghost" onPress={onLogout} />
    </ScrollView>
  );
}
