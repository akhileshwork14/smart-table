import React, { useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { api, errMsg } from '../api';
import { usePoll } from '../hooks';
import type { Unassigned, WaiterLoad } from '../types';
import { Btn, Card, Empty, ErrorBox, Pill, Title } from '../ui';
import { c } from '../theme';

const avail: Record<string, string> = { AVAILABLE: c.ok, BUSY: c.warn, ON_BREAK: c.info, OFFLINE: c.muted };

export function Team() {
  const work = usePoll(() => api.get<WaiterLoad[]>('/assignments/workload'), 4000);
  const un = usePoll(() => api.get<Unassigned[]>('/assignments/unassigned'), 4000);
  const [pick, setPick] = useState<string | null>(null); // sessionId being assigned
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function assign(sessionId: string, waiterId: string) {
    setBusy(true); setErr(null);
    try {
      await api.post('/assignments/manual', { sessionId, waiterId, reason: 'Assigned from mobile' });
      setPick(null); await Promise.all([work.reload(), un.reload()]);
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }
  const reload = () => { work.reload(); un.reload(); };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8 }}><Title>Team</Title><ErrorBox text={err ?? work.error ?? un.error} /></View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4 }} refreshControl={<RefreshControl refreshing={false} onRefresh={reload} />}>
        {(un.data ?? []).length > 0 && (
          <>
            <Text style={{ fontWeight: '800', marginBottom: 8, color: c.bad }}>Needs a waiter</Text>
            {un.data!.map((u) => (
              <Card key={u.sessionId} style={{ borderColor: c.bad }}>
                <Text style={{ fontWeight: '800' }}>{u.label}</Text>
                {pick === u.sessionId ? (
                  <View style={{ marginTop: 8, gap: 6 }}>
                    {(work.data ?? []).filter((w) => w.availability !== 'OFFLINE').map((w) => (
                      <Btn key={w.waiterId} title={`${w.fullName} (${w.activeTables} active)`} kind="ghost" busy={busy} onPress={() => assign(u.sessionId, w.waiterId)} />
                    ))}
                    <Btn title="Cancel" kind="ghost" onPress={() => setPick(null)} />
                  </View>
                ) : <View style={{ marginTop: 8 }}><Btn title="Assign a waiter" onPress={() => setPick(u.sessionId)} /></View>}
              </Card>
            ))}
          </>
        )}
        <Text style={{ fontWeight: '800', marginVertical: 8 }}>Waiter workload</Text>
        {!work.loading && (work.data ?? []).length === 0 && <Empty text="No waiters yet." />}
        {(work.data ?? []).map((w) => (
          <Card key={w.waiterId}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontWeight: '800' }}>{w.fullName}</Text>
              <Pill text={w.availability.replace('_', ' ')} color={avail[w.availability] ?? c.muted} />
            </View>
            <Text style={{ fontSize: 24, fontWeight: '800', marginTop: 4 }}>{w.activeTables}
              <Text style={{ fontSize: 12, color: c.muted, fontWeight: '400' }}> active table{w.activeTables === 1 ? '' : 's'}</Text></Text>
            {w.tables.length > 0 && <Text style={{ color: c.muted, fontSize: 12 }}>{w.tables.map((t) => t.code).join(', ')}</Text>}
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}
