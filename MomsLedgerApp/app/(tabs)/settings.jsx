import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import apiClient from '../../src/api/client';
import { useAuthStore } from '../../src/store/authStore';
import { MoneyMath } from '../../src/utils/math';

const CATEGORY_TYPES = ['CEREAL', 'ONION', 'CUSTOM'];
const PREFS_STORAGE_KEY = 'ledger_settings_v1';

const DEFAULT_PREFS = {
  hideBalancesOnOpen: true,
  warnOnCreditLimit: true,
  showItemFieldInModal: true,
  includePhoneInStatement: true,
};

function normalizeList(payload) {
  return Array.isArray(payload) ? payload : payload?.results ?? [];
}

export default function SettingsScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  // Category creation state
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('🌾');
  const [catType, setCatType] = useState('CUSTOM');
  const [creating, setCreating] = useState(false);

  // Connection diagnostic state
  const [testingConn, setTestingConn] = useState(false);
  const [connStatus, setConnStatus] = useState(null);

  // Export/summary share state
  const [sharingSummary, setSharingSummary] = useState(false);

  const apiUrl = (
    process.env.EXPO_PUBLIC_API_URL || 'http://192.168.100.6:8000/api'
  ).replace(/\/+$/, '');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const raw = await SecureStore.getItemAsync(PREFS_STORAGE_KEY);
        if (active && raw) {
          setPrefs({ ...DEFAULT_PREFS, ...JSON.parse(raw) });
        }
      } catch {
        // Keep defaults if storage read fails
      } finally {
        if (active) setPrefsLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const updatePref = useCallback(async (key, value) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      SecureStore.setItemAsync(PREFS_STORAGE_KEY, JSON.stringify(next)).catch(
        () => {}
      );
      return next;
    });
  }, []);

  const handleTestConnection = async () => {
    setTestingConn(true);
    setConnStatus(null);
    const started = Date.now();
    try {
      const res = await apiClient.get('/categories/');
      const count = normalizeList(res.data).length;
      const ms = Date.now() - started;
      setConnStatus({
        ok: true,
        text: `Connected (${res.status}) · ${ms} ms · ${count} categories`,
      });
    } catch (err) {
      const status = err.response?.status;
      setConnStatus({
        ok: false,
        text: status
          ? `HTTP ${status}: ${err.response?.data?.detail || 'Request failed'}`
          : `${err.code || 'NETWORK'}: ${err.message}`,
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleShareBusinessSnapshot = async () => {
    setSharingSummary(true);
    try {
      const [catRes, custRes] = await Promise.all([
        apiClient.get('/categories/'),
        apiClient.get('/customers/'),
      ]);
      const cats = normalizeList(catRes.data);
      const custs = normalizeList(custRes.data);

      let pendingTotal = '0.00';
      let overLimitCount = 0;
      for (const c of custs) {
        const bal = c.current_balance ?? '0.00';
        const limit = c.credit_limit ?? '0.00';
        pendingTotal = MoneyMath.add(pendingTotal, bal);
        if (
          MoneyMath.compare(limit, '0') > 0 &&
          MoneyMath.compare(bal, limit) > 0
        ) {
          overLimitCount += 1;
        }
      }

      const lines = [
        "Mom's Ledger — Business Snapshot",
        `Categories: ${cats.length}`,
        `Customers: ${custs.length}`,
        `Total Pending: ${MoneyMath.format(pendingTotal)}`,
        `Over Credit Limit: ${overLimitCount}`,
      ];

      await Share.share({ message: lines.join('\n') });
    } catch {
      Alert.alert(
        'Snapshot failed',
        'Could not fetch live balances to build the summary.'
      );
    } finally {
      setSharingSummary(false);
    }
  };

  const handleResetPrefs = () => {
    Alert.alert(
      'Reset preferences',
      'Restore default privacy, credit-limit warning, and statement settings?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          onPress: async () => {
            setPrefs(DEFAULT_PREFS);
            await SecureStore.deleteItemAsync(PREFS_STORAGE_KEY).catch(
              () => {}
            );
          },
        },
      ]
    );
  };

  const handleAddCategory = async () => {
    if (!catName.trim()) {
      Alert.alert('Missing name', 'Enter a category name first.');
      return;
    }

    setCreating(true);
    try {
      await apiClient.post('/categories/', {
        name: catName.trim(),
        icon: catIcon.trim() || '📦',
        category_type: catType,
      });
      setCatName('');
      Alert.alert('Saved', 'Category added. Return to Dashboard to view it.');
    } catch (err) {
      const msg =
        err.response?.data?.detail ||
        JSON.stringify(err.response?.data || 'Could not create category.');
      Alert.alert('Error', msg);
    } finally {
      setCreating(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Sign out', 'Clear saved tokens and return to login?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Settings</Text>

      {/* Account */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Account & Session</Text>
        <Text style={styles.rowText}>
          User: {user?.username || '—'}
          {user?.role ? ` (${user.role})` : ''}
        </Text>
        <Text style={styles.metaText}>
          Auth storage: expo-secure-store (JWT Bearer)
        </Text>
      </View>

      {/* Privacy & Ledger Rules */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Ledger & Privacy</Text>

        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={styles.switchLabel}>Mask balances on open</Text>
            <Text style={styles.switchSub}>
              Show •••••• until toggled on dashboard cards
            </Text>
          </View>
          <Switch
            value={prefs.hideBalancesOnOpen}
            onValueChange={(v) => updatePref('hideBalancesOnOpen', v)}
            disabled={!prefsLoaded}
            trackColor={{ false: '#CFD8DC', true: '#9FA8DA' }}
            thumbColor={prefs.hideBalancesOnOpen ? '#1A237E' : '#ECEFF1'}
          />
        </View>

        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={styles.switchLabel}>Credit-limit confirmation</Text>
            <Text style={styles.switchSub}>
              Prompt before saving debts above customer limit
            </Text>
          </View>
          <Switch
            value={prefs.warnOnCreditLimit}
            onValueChange={(v) => updatePref('warnOnCreditLimit', v)}
            disabled={!prefsLoaded}
            trackColor={{ false: '#CFD8DC', true: '#9FA8DA' }}
            thumbColor={prefs.warnOnCreditLimit ? '#1A237E' : '#ECEFF1'}
          />
        </View>

        <View style={styles.switchRow}>
          <View style={styles.switchCopy}>
            <Text style={styles.switchLabel}>Item / cereal field in modal</Text>
            <Text style={styles.switchSub}>
              Display optional commodity input when recording debt
            </Text>
          </View>
          <Switch
            value={prefs.showItemFieldInModal}
            onValueChange={(v) => updatePref('showItemFieldInModal', v)}
            disabled={!prefsLoaded}
            trackColor={{ false: '#CFD8DC', true: '#9FA8DA' }}
            thumbColor={prefs.showItemFieldInModal ? '#1A237E' : '#ECEFF1'}
          />
        </View>

        <View style={[styles.switchRow, styles.lastRow]}>
          <View style={styles.switchCopy}>
            <Text style={styles.switchLabel}>Include phone on statements</Text>
            <Text style={styles.switchSub}>
              Attach customer phone number when sharing receipts
            </Text>
          </View>
          <Switch
            value={prefs.includePhoneInStatement}
            onValueChange={(v) => updatePref('includePhoneInStatement', v)}
            disabled={!prefsLoaded}
            trackColor={{ false: '#CFD8DC', true: '#9FA8DA' }}
            thumbColor={prefs.includePhoneInStatement ? '#1A237E' : '#ECEFF1'}
          />
        </View>
      </View>

      {/* Add Category */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Add Business Category</Text>
        <TextInput
          style={styles.input}
          placeholder="Category name (e.g. Maize, Onions)"
          value={catName}
          onChangeText={setCatName}
        />
        <TextInput
          style={styles.input}
          placeholder="Emoji icon (e.g. 🌾, 🧅)"
          value={catIcon}
          onChangeText={setCatIcon}
        />
        <View style={styles.typeRow}>
          {CATEGORY_TYPES.map((type) => (
            <TouchableOpacity
              key={type}
              style={[styles.typePill, catType === type && styles.typeActive]}
              onPress={() => setCatType(type)}
            >
              <Text
                style={[
                  styles.typeText,
                  catType === type && styles.typeTextActive,
                ]}
              >
                {type}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity
          style={[styles.primaryBtn, creating && { opacity: 0.65 }]}
          onPress={handleAddCategory}
          disabled={creating}
        >
          {creating ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryText}>Add Category</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Reports & Diagnostics */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Reports & Diagnostics</Text>
        <Text style={styles.metaText}>API Base: {apiUrl}</Text>
        <Text style={styles.metaText}>Currency: KES (Big.js 2dp half-up)</Text>

        <View style={styles.actionStack}>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={handleShareBusinessSnapshot}
            disabled={sharingSummary}
          >
            <Ionicons name="share-outline" size={18} color="#1A237E" />
            <Text style={styles.secondaryText}>
              {sharingSummary ? 'Preparing snapshot...' : 'Share Business Snapshot'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={handleTestConnection}
            disabled={testingConn}
          >
            <Ionicons name="pulse-outline" size={18} color="#1A237E" />
            <Text style={styles.secondaryText}>
              {testingConn ? 'Testing API...' : 'Test Backend Connection'}
            </Text>
          </TouchableOpacity>

          {connStatus ? (
            <View
              style={[
                styles.statusBox,
                connStatus.ok ? styles.statusOk : styles.statusErr,
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  { color: connStatus.ok ? '#1B5E20' : '#B71C1C' },
                ]}
              >
                {connStatus.text}
              </Text>
            </View>
          ) : null}

          <TouchableOpacity style={styles.ghostBtn} onPress={handleResetPrefs}>
            <Text style={styles.ghostText}>Reset Local Preferences</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Sign Out */}
      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Ionicons name="log-out-outline" size={20} color="#C62828" />
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FA' },
  content: { padding: 20, paddingTop: 52, paddingBottom: 44 },
  title: { fontSize: 24, fontWeight: 'bold', color: '#1A237E', marginBottom: 18 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#ECEFF1',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#263238',
    marginBottom: 12,
  },
  rowText: { fontSize: 15, color: '#263238', fontWeight: '500' },
  metaText: { fontSize: 12, color: '#78909C', marginTop: 4 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F3F5',
    gap: 12,
  },
  lastRow: { borderBottomWidth: 0, paddingBottom: 2 },
  switchCopy: { flex: 1 },
  switchLabel: { fontSize: 14, fontWeight: '600', color: '#263238' },
  switchSub: { fontSize: 12, color: '#78909C', marginTop: 2 },
  input: {
    borderWidth: 1,
    borderColor: '#CFD8DC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 10,
    backgroundColor: '#FAFAFA',
  },
  typeRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  typePill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CFD8DC',
    alignItems: 'center',
  },
  typeActive: { backgroundColor: '#1A237E', borderColor: '#1A237E' },
  typeText: { fontSize: 12, fontWeight: '600', color: '#455A64' },
  typeTextActive: { color: '#fff' },
  primaryBtn: {
    backgroundColor: '#1A237E',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  actionStack: { marginTop: 14, gap: 10 },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C5CAE9',
    backgroundColor: '#F3F5FC',
  },
  secondaryText: { color: '#1A237E', fontWeight: '600', fontSize: 14 },
  statusBox: { padding: 10, borderRadius: 10 },
  statusOk: { backgroundColor: '#E8F5E9' },
  statusErr: { backgroundColor: '#FFEBEE' },
  statusText: { fontSize: 12, fontWeight: '600' },
  ghostBtn: { alignItems: 'center', paddingVertical: 6 },
  ghostText: { color: '#607D8B', fontSize: 13, fontWeight: '600' },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFEBEE',
    borderRadius: 12,
    paddingVertical: 14,
  },
  logoutText: { color: '#C62828', fontWeight: '700', fontSize: 15 },
});