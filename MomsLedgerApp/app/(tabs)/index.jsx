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
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import apiClient from '../../src/api/client';
import { useAuthStore } from '../../src/store/authStore';
import { MoneyMath } from '../../src/utils/math';

function getTodayIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

<<<<<<< HEAD
function normalizeList(payload) {
  return Array.isArray(payload) ? payload : payload?.results ?? [];
}

=======
>>>>>>> ab423fab9499e557594c6b440ef96b767f4bb7bd
export default function DashboardScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [ledgerEntries, setLedgerEntries] = useState([]);
  const [showBalances, setShowBalances] = useState(false);

  const fetchDashboardData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');

    try {
<<<<<<< HEAD
      const [catResult, custResult, ledgerResult] = await Promise.allSettled([
=======
      const [catRes, custRes, ledgerRes] = await Promise.all([
>>>>>>> ab423fab9499e557594c6b440ef96b767f4bb7bd
        apiClient.get('/categories/'),
        apiClient.get('/customers/'),
        apiClient.get('/ledger/'),
      ]);

<<<<<<< HEAD
      const failedEndpoints = [];

      if (catResult.status === 'fulfilled') {
        setCategories(normalizeList(catResult.value.data));
      } else {
        console.log('Error fetching categories:', catResult.reason);
        failedEndpoints.push('categories');
      }

      if (custResult.status === 'fulfilled') {
        setCustomers(normalizeList(custResult.value.data));
      } else {
        console.log('Error fetching customers:', custResult.reason);
        failedEndpoints.push('customers');
      }

      if (ledgerResult.status === 'fulfilled') {
        setLedgerEntries(normalizeList(ledgerResult.value.data));
      } else {
        console.log('Error fetching ledger:', ledgerResult.reason);
        failedEndpoints.push('ledger');
      }

      if (failedEndpoints.length > 0) {
        setError(
          `Could not load: ${failedEndpoints.join(', ')}. Check Django server and pull down to retry.`
        );
      }
=======
      const normalizeList = (payload) =>
        Array.isArray(payload) ? payload : payload?.results ?? [];

      setCategories(normalizeList(catRes.data));
      setCustomers(normalizeList(custRes.data));
      setLedgerEntries(normalizeList(ledgerRes.data));
    } catch (err) {
      const msg =
        err.response?.data?.detail ||
        err.response?.data?.error ||
        'Could not load dashboard totals. Pull down to retry.';
      setError(msg);
>>>>>>> ab423fab9499e557594c6b440ef96b767f4bb7bd
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData(false);
  }, [fetchDashboardData]);

  const {
    totalPending,
    collectedToday,
    categoryBalances,
    flaggedCustomerCount,
  } = useMemo(() => {
    const today = getTodayIsoDate();
    const byCategory = {};

    let pendingSum = '0.00';
    let flaggedCount = 0;

    for (const customer of customers) {
      const bal = customer.current_balance ?? '0.00';
      pendingSum = MoneyMath.add(pendingSum, bal);

      const catId = customer.category;
      byCategory[catId] = MoneyMath.add(byCategory[catId] ?? '0.00', bal);

      const limit = customer.credit_limit ?? '0.00';
      if (Number(bal) > Number(limit) && Number(limit) > 0) {
        flaggedCount += 1;
      }
    }

    let todayCollected = '0.00';
    for (const entry of ledgerEntries) {
      if (entry.entry_type === 'PAYMENT' && entry.date === today) {
        todayCollected = MoneyMath.add(todayCollected, entry.amount ?? '0.00');
      }
    }

    return {
      totalPending: pendingSum,
      collectedToday: todayCollected,
      categoryBalances: byCategory,
      flaggedCustomerCount: flaggedCount,
    };
  }, [customers, ledgerEntries]);

  const maskMoney = (amount) =>
    showBalances ? MoneyMath.format(amount ?? '0.00') : '••••••';

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#1A237E" />
      </View>
    );
  }

  const displayName = user?.first_name || user?.username || 'Mom';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => fetchDashboardData(true)}
          colors={['#1A237E']}
        />
      }
    >
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Hello, {displayName}! 👋</Text>
          <Text style={styles.dateText}>
            {getTodayIsoDate()} · Live ledger summary
          </Text>
        </View>
        <TouchableOpacity
          style={styles.privacyBtn}
          onPress={() => setShowBalances((prev) => !prev)}
          accessibilityLabel="Toggle balance visibility"
        >
          <Ionicons
            name={showBalances ? 'eye-off' : 'eye'}
            size={24}
            color="#1A237E"
          />
        </TouchableOpacity>
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Ionicons name="warning-outline" size={20} color="#B71C1C" />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {/* Summary Tiles */}
      <View style={styles.statsContainer}>
        <View style={[styles.statCard, { backgroundColor: '#E8EAF6' }]}>
          <Text style={styles.statLabel}>Total Pending Debts</Text>
          <Text style={styles.statValue}>{maskMoney(totalPending)}</Text>
          <Text style={styles.statMeta}>{customers.length} customers</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: '#E8F5E9' }]}>
          <Text style={styles.statLabel}>Collected Today</Text>
          <Text style={[styles.statValue, { color: '#1B5E20' }]}>
            {maskMoney(collectedToday)}
          </Text>
          <Text style={styles.statMeta}>Payments logged</Text>
        </View>
      </View>

      {/* Quick Actions */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          style={styles.actionChip}
          onPress={() => router.push('/customers')}
        >
          <Ionicons name="people-outline" size={18} color="#1A237E" />
          <Text style={styles.actionChipText}>All Customers</Text>
        </TouchableOpacity>

        {flaggedCustomerCount > 0 ? (
          <View style={styles.alertChip}>
            <Ionicons name="alert-circle" size={18} color="#C62828" />
            <Text style={styles.alertChipText}>
              {flaggedCustomerCount} over credit limit
            </Text>
          </View>
        ) : null}
      </View>

      {/* Category Cards */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Business Categories</Text>

        {categories.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No categories yet</Text>
            <Text style={styles.emptySubtitle}>
              Add a category in Django Admin or Settings to start tracking debts.
            </Text>
          </View>
        ) : (
          <View style={styles.categoryGrid}>
            {categories.map((cat) => {
              const catBalance = categoryBalances[cat.id] ?? '0.00';
              return (
                <TouchableOpacity
                  key={cat.id}
                  style={styles.categoryCard}
                  onPress={() => router.push(`/category/${cat.id}`)}
                >
                  <Text style={styles.catIcon}>{cat.icon || '📦'}</Text>
                  <View style={styles.catInfo}>
                    <Text style={styles.catName}>{cat.name}</Text>
                    <Text style={styles.catType}>{cat.category_type}</Text>
                  </View>
                  <Text style={styles.catBalance}>{maskMoney(catBalance)}</Text>
                  <Ionicons name="chevron-forward" size={18} color="#9E9E9E" />
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FA' },
  content: { padding: 20, paddingBottom: 36 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 24,
  },
  greeting: { fontSize: 24, fontWeight: 'bold', color: '#1A237E' },
  dateText: { fontSize: 13, color: '#666', marginTop: 2 },
  privacyBtn: {
    backgroundColor: '#fff',
    padding: 10,
    borderRadius: 12,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFEBEE',
    borderColor: '#EF9A9A',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 18,
  },
  errorText: { flex: 1, color: '#B71C1C', fontSize: 13 },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    padding: 16,
    borderRadius: 16,
  },
  statLabel: { fontSize: 12, color: '#455A64', marginBottom: 6 },
  statValue: { fontSize: 18, fontWeight: 'bold', color: '#1A237E' },
  statMeta: { fontSize: 11, color: '#607D8B', marginTop: 6 },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 24,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE1F9',
  },
  actionChipText: { color: '#1A237E', fontWeight: '600', fontSize: 13 },
  alertChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFEBEE',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  alertChipText: { color: '#C62828', fontWeight: '600', fontSize: 13 },
  section: { marginBottom: 20 },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#263238',
    marginBottom: 14,
  },
  categoryGrid: { gap: 12 },
  categoryCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 2,
    borderWidth: 1,
    borderColor: '#ECEFF1',
  },
  catIcon: { fontSize: 24, marginRight: 14 },
  catInfo: { flex: 1 },
  catName: { fontSize: 16, fontWeight: '600', color: '#263238' },
  catType: { fontSize: 11, color: '#78909C', marginTop: 2 },
  catBalance: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#1A237E',
    marginRight: 8,
  },
  emptyCard: {
    backgroundColor: '#fff',
    borderRadius: 15,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECEFF1',
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#37474F' },
  emptySubtitle: {
    fontSize: 13,
    color: '#78909C',
    textAlign: 'center',
    marginTop: 6,
  },
});