import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { loadConfig, logout, restore, setExpiredHandler } from './src/api';
import { Login } from './src/Login';
import { Orders } from './src/screens/Orders';
import { Tables } from './src/screens/Tables';
import { Team } from './src/screens/Team';
import { Me } from './src/screens/Me';
import type { SessionUser } from './src/types';
import { c } from './src/theme';

type Tab = 'orders' | 'tables' | 'team' | 'me';

export default function App() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [tab, setTab] = useState<Tab>('orders');

  useEffect(() => {
    setExpiredHandler(() => setUser(null));
    (async () => { await loadConfig(); setUser(await restore()); setReady(true); })();
  }, []);

  async function signOut() { await logout(); setUser(null); setTab('orders'); }

  if (!ready) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator /></View>;

  // Kitchen accounts use the kitchen screen, not this app.
  const allowed = user && ['WAITER', 'MANAGER', 'COUNTER'].includes(user.role);
  if (!user || !allowed) {
    return <SafeAreaProvider><StatusBar style="dark" /><Login onDone={setUser} /></SafeAreaProvider>;
  }

  // Waiters see their own tables only (the API scopes it); managers and the owner also get Team.
  const tabs: [Tab, string][] = [['orders', 'Orders'], ['tables', 'Tables'],
    ...(user.role === 'WAITER' ? [] : [['team', 'Team'] as [Tab, string]]), ['me', 'Me']];

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
        <View style={{ flex: 1 }}>
          {tab === 'orders' && <Orders user={user} />}
          {tab === 'tables' && <Tables user={user} />}
          {tab === 'team' && user.role !== 'WAITER' && <Team />}
          {tab === 'me' && <Me user={user} onLogout={signOut} />}
        </View>
        <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: c.line, backgroundColor: '#fff' }}>
          {tabs.map(([k, label]) => (
            <Pressable key={k} onPress={() => setTab(k)} style={{ flex: 1, paddingVertical: 14, alignItems: 'center' }}>
              <Text style={{ fontWeight: '800', color: tab === k ? c.brand : c.muted }}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
