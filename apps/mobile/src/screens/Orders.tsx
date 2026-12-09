import React, { useState } from 'react';
import { RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { api, errMsg, money, timeAgo } from '../api';
import { usePoll } from '../hooks';
import type { Order, SessionUser } from '../types';
import { Btn, Card, Empty, ErrorBox, Pill, Title } from '../ui';
import { c, statusColor } from '../theme';

const FILTERS = ['PENDING_ACCEPTANCE', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED'] as const;

export function Orders({ user }: { user: SessionUser }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('PENDING_ACCEPTANCE');
  const { data, error, reload, loading } = usePoll(() => api.get<Order[]>(`/orders?status=${filter}`), 4000);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const canReject = user.role === 'COUNTER' || user.role === 'MANAGER';

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key); setErr(null);
    try { await fn(); await reload(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(null); }
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
        <Title>Orders</Title>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8, flexGrow: 0 }}>
          {FILTERS.map((f) => (
            <Text key={f} onPress={() => setFilter(f)} style={{
              marginRight: 8, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, overflow: 'hidden', fontWeight: '700', fontSize: 12,
              backgroundColor: filter === f ? c.brand : '#e5e7eb', color: filter === f ? '#fff' : c.ink,
            }}>{f.replace('_', ' ')}</Text>
          ))}
        </ScrollView>
        <ErrorBox text={err ?? error} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4 }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} />}>
        {!loading && (data ?? []).length === 0 && <Empty text="No orders here." />}
        {(data ?? []).map((o) => (
          <Card key={o.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontWeight: '800', fontSize: 16 }}>#{o.orderNo} · {o.tableLabel}</Text>
              <Pill text={o.status.replace('_', ' ')} color={statusColor[o.status] ?? c.muted} />
            </View>
            <Text style={{ color: c.muted, fontSize: 12, marginVertical: 4 }}>{timeAgo(o.createdAt)} · {money(o.totalMinor)}</Text>
            {o.items.map((i) => (
              <View key={i.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5 }}>
                <View style={{ flex: 1 }}>
                  <Text>{i.quantity} × {i.name}</Text>
                  {i.specialInstructions ? <Text style={{ color: c.warn, fontSize: 12 }}>Note: {i.specialInstructions}</Text> : null}
                </View>
                {i.status === 'READY'
                  ? <Btn title="Serve" kind="ok" busy={busy === i.id} onPress={() => act(i.id, () => api.post(`/order-items/${i.id}/serve`))} />
                  : <Pill text={i.status.replace('_', ' ')} color={statusColor[i.status] ?? c.muted} />}
              </View>
            ))}
            {o.status === 'PENDING_ACCEPTANCE' && (
              rejecting === o.id ? (
                <View style={{ marginTop: 8 }}>
                  <TextInput value={reason} onChangeText={setReason} placeholder="Reason (min 3 characters)"
                    style={{ borderWidth: 1, borderColor: c.line, borderRadius: 10, padding: 10, marginBottom: 8 }} />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}><Btn title="Cancel" kind="ghost" onPress={() => { setRejecting(null); setReason(''); }} /></View>
                    <View style={{ flex: 1 }}><Btn title="Reject" kind="danger" busy={busy === o.id}
                      onPress={() => act(o.id, async () => { await api.post(`/orders/${o.id}/reject`, { reason }); setRejecting(null); setReason(''); })} /></View>
                  </View>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <View style={{ flex: 1 }}><Btn title="Accept" kind="ok" busy={busy === o.id} onPress={() => act(o.id, () => api.post(`/orders/${o.id}/accept`))} /></View>
                  {canReject && <View style={{ flex: 1 }}><Btn title="Reject" kind="ghost" onPress={() => setRejecting(o.id)} /></View>}
                </View>
              )
            )}
          </Card>
        ))}
      </ScrollView>
    </View>
  );
}
