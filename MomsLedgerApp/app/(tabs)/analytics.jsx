import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import apiClient from '../../src/api/client';
import { MoneyMath } from '../../src/utils/math';

function normalizeList(payload) {
  return Array.isArray(payload) ? payload : payload?.results ?? [];
}

export default function AnalyticsScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [entries, setEntries] = useState([]);

  const loadAnalytics = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [catRes, custRes, ledgerRes] = await Promise.all([
        apiClient.get('/categories/'),
        apiClient.get('/customers/'),
        apiClient.get('/ledger/'),
      ]);
      setCategories(normalizeList(catRes.data));
      setCustomers(normalizeList(custRes.data));
      setEntries(normalizeList(ledgerRes.data));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics(false);
  }, [loadAnalytics]);

  const summary = useMemo(() => {
    let totalDebts = '0.00';
    let totalPayments = '0.00';
    let totalDiscounts = '0.00';
    for (const e of entries) {
      const amt = e.amount ?? '0.00';
      if (e.entry_type === 'DEBT') totalDebts = MoneyMath.add(totalDebts, amt);
      else if (e.entry_type === 'PAYMENT')
        totalPayments = MoneyMath.add(totalPayments, amt);
      else if (e.entry_type === 'DISCOUNT')
        totalDiscounts = MoneyMath.add(totalDiscounts, amt);
    }

    let pendingTotal = '0.00';
    const byCat = {};
    for (const c of customers) {
      const bal = c.current_balance ?? '0.00';
      pendingTotal = MoneyMath.add(pendingTotal, bal);
      byCat[c.category] = MoneyMath.add(byCat[c.category] ?? '0.00', bal);
    }

    const topDebtors = [...customers]
      .sort((a, b) =>
        MoneyMath.compare(b.current_balance ?? '0', a.current_balance ?? '0')
      )
      .slice(0, 5);

    const catBreakdown = categories.map((cat) => {
      const balance = byCat[cat.id] ?? '0.00';
      const pct =
        MoneyMath.compare(pendingTotal, '0') > 0
          ? Math.min(
              100,
              Math.max(0, (Number(balance) / Number(pendingTotal)) * 100)
            )
          : 0;
      return { ...cat, balance, pct };
    });

    return {
      totalDebts,
      totalPayments,
      totalDiscounts,
      pendingTotal,
      topDebtors,
      catBreakdown,
    };
  }, [categories, customers, entries]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#1A237E" />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadAnalytics(true)}
          colors={['#1A237E']}
        />
      }
    >
      <Text style={styles.title}>Analytics</Text>
      <Text style={styles.subtitle}>
        Exact KES totals across {entries.length} ledger entries
      </Text>

      <View style={styles.kpiGrid}>
        <View style={[styles.kpiCard, { backgroundColor: '#FFEBEE' }]}>
          <Text style={styles.kpiLabel}>Total Debts</Text>
          <Text style={[styles.kpiValue, { color: '#C62828' }]}>
            {MoneyMath.format(summary.totalDebts)}
          </Text>
        </View>
        <View style={[styles.kpiCard, { backgroundColor: '#E8F5E9' }]}>
          <Text style={styles.kpiLabel}>Total Payments</Text>
          <Text style={[styles.kpiValue, { color: '#1B5E20' }]}>
            {MoneyMath.format(summary.totalPayments)}
          </Text>
        </View>
        <View style={[styles.kpiCard, { backgroundColor: '#FFF3E0' }]}>
          <Text style={styles.kpiLabel}>Discounts Given</Text>
          <Text style={[styles.kpiValue, { color: '#E65100' }]}>
            {MoneyMath.format(summary.totalDiscounts)}
          </Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Pending Share by Category</Text>
      <View style={styles.box}>
        {summary.catBreakdown.length === 0 ? (
          <Text style={styles.muted}>No categories available.</Text>
        ) : (
          summary.catBreakdown.map((cat) => (
            <View key={cat.id} style={styles.barRow}>
              <View style={styles.barHeader}>
                <Text style={styles.barLabel}>
                  {cat.icon ? `${cat.icon} ` : ''}
                  {cat.name}
                </Text>
                <Text style={styles.barAmt}>
                  {MoneyMath.format(cat.balance)} ({cat.pct.toFixed(0)}%)
                </Text>
              </View>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${cat.pct}%` }]} />
              </View>
            </View>
          ))
        )}
      </View>

      <Text style={styles.sectionTitle}>Top Pending Balances</Text>
      <View style={styles.box}>
        {summary.topDebtors.length === 0 ? (
          <Text style={styles.muted}>No customers yet.</Text>
        ) : (
          summary.topDebtors.map((c, idx) => (
            <TouchableOpacity
              key={c.id}
              style={styles.debtorRow}
              onPress={() => router.push(`/customer/${c.id}`)}
            >
              <Text style={styles.rank}>#{idx + 1}</Text>
              <Text style={styles.debtorName}>{c.name}</Text>
              <Text style={styles.debtorAmt}>
                {MoneyMath.format(c.current_balance)}
              </Text>
            </TouchableOpacity>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FA' },
  content: { padding: 20, paddingTop: 52, paddingBottom: 36 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 24, fontWeight: 'bold', color: '#1A237E' },
  subtitle: { fontSize: 13, color: '#607D8B', marginTop: 2, marginBottom: 18 },
  kpiGrid: { gap: 10, marginBottom: 22 },
  kpiCard: { padding: 16, borderRadius: 14 },
  kpiLabel: { fontSize: 12, color: '#455A64' },
  kpiValue: { fontSize: 20, fontWeight: 'bold', marginTop: 4 },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#263238',
    marginBottom: 10,
  },
  box: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 22,
    borderWidth: 1,
    borderColor: '#ECEFF1',
  },
  barRow: { marginBottom: 14 },
  barHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  barLabel: { fontSize: 14, fontWeight: '600', color: '#263238' },
  barAmt: { fontSize: 13, color: '#1A237E', fontWeight: '600' },
  track: {
    height: 8,
    backgroundColor: '#ECEFF1',
    borderRadius: 4,
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: '#1A237E', borderRadius: 4 },
  debtorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F3F5',
  },
  rank: { width: 32, fontWeight: '700', color: '#607D8B' },
  debtorName: { flex: 1, fontSize: 15, color: '#263238', fontWeight: '500' },
  debtorAmt: { fontSize: 15, fontWeight: '700', color: '#C62828' },
  muted: { color: '#78909C', fontSize: 14 },
});