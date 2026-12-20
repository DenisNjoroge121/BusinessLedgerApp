import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Big from 'big.js';
import apiClient from '../../src/api/client';
import { MoneyMath } from '../../src/utils/math';

export default function CategoryDetailScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [category, setCategory] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [ledgerEntries, setLedgerEntries] = useState([]);
  const [showBalances, setShowBalances] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [itemFilter, setItemFilter] = useState('ALL');

  const fetchCategoryData = useCallback(
    async (isRefresh = false) => {
      if (!id) return;

      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');

      try {
        const [catRes, custRes, ledgerRes] = await Promise.all([
          apiClient.get(`/categories/${id}/`),
          apiClient.get(`/customers/?category=${id}`),
          apiClient.get('/ledger/'),
        ]);

        const normalizeList = (payload) =>
          Array.isArray(payload) ? payload : payload?.results ?? [];

        const catCustomers = normalizeList(custRes.data);
        const customerIds = new Set(catCustomers.map((c) => c.id));
        const catEntries = normalizeList(ledgerRes.data).filter((entry) =>
          customerIds.has(entry.customer)
        );

        setCategory(catRes.data);
        setCustomers(catCustomers);
        setLedgerEntries(catEntries);
      } catch (err) {
        const msg =
          err.response?.data?.detail ||
          err.response?.data?.error ||
          'Could not load category customers. Pull down to retry.';
        setError(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id]
  );

  useEffect(() => {
    fetchCategoryData(false);
  }, [fetchCategoryData]);

  const metrics = useMemo(() => {
    let pending = '0.00';
    for (const customer of customers) {
      pending = MoneyMath.add(pending, customer.current_balance ?? '0.00');
    }

    let collected = '0.00';
    let discounts = '0.00';
    for (const entry of ledgerEntries) {
      if (entry.entry_type === 'PAYMENT') {
        collected = MoneyMath.add(collected, entry.amount ?? '0.00');
      } else if (entry.entry_type === 'DISCOUNT') {
        discounts = MoneyMath.add(discounts, entry.amount ?? '0.00');
      }
    }

    return { pending, collected, discounts };
  }, [customers, ledgerEntries]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const debtCustomerIds = new Set(
      ledgerEntries
        .filter((entry) => {
          if (entry.entry_type !== 'DEBT') return false;
          if (itemFilter === 'CEREAL') return Boolean(entry.cereal_type);
          if (itemFilter === 'ONION') return !entry.cereal_type;
          return true;
        })
        .map((entry) => entry.customer)
    );

    return customers.filter((customer) => {
      const matchesSearch =
        !q ||
        customer.name?.toLowerCase().includes(q) ||
        customer.phone?.toLowerCase().includes(q);
      const matchesFilter = itemFilter === 'ALL' || debtCustomerIds.has(customer.id);
      return matchesSearch && matchesFilter;
    });
  }, [customers, ledgerEntries, searchQuery, itemFilter]);

  const maskMoney = (amount) =>
    showBalances ? MoneyMath.format(amount ?? '0.00') : '••••••';

  const isOverLimit = (customer) => {
    try {
      const bal = new Big(customer.current_balance ?? '0');
      const limit = new Big(customer.credit_limit ?? '0');
      return limit.gt(0) && bal.gt(limit);
    } catch {
      return false;
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#1A237E" />
      </View>
    );
  }

  const showItemTabs =
    category?.category_type === 'CEREAL' || category?.category_type === 'ONION';

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#1A237E" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {category?.icon ? `${category.icon} ` : ''}
            {category?.name || 'Category'}
          </Text>
          <Text style={styles.headerSubtitle}>
            {category?.category_type || 'CUSTOM'}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.privacyBtn}
          onPress={() => setShowBalances((prev) => !prev)}
          accessibilityLabel="Toggle balance visibility"
        >
          <Ionicons
            name={showBalances ? 'eye-off' : 'eye'}
            size={22}
            color="#1A237E"
          />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchCategoryData(true)}
            colors={['#1A237E']}
          />
        }
      >
        {error ? (
          <View style={styles.errorBanner}>
            <Ionicons name="warning-outline" size={20} color="#B71C1C" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {/* Summary Card */}
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Pending Balance</Text>
          <Text style={styles.summaryValue}>{maskMoney(metrics.pending)}</Text>

          <View style={styles.subMetricsRow}>
            <View style={styles.subMetric}>
              <Text style={styles.subMetricLabel}>Collected</Text>
              <Text style={styles.subMetricValue}>
                {maskMoney(metrics.collected)}
              </Text>
            </View>
            <View style={styles.subMetricDivider} />
            <View style={styles.subMetric}>
              <Text style={styles.subMetricLabel}>Discounts</Text>
              <Text style={styles.subMetricValue}>
                {maskMoney(metrics.discounts)}
              </Text>
            </View>
          </View>
        </View>

        {/* Search & Filter */}
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color="#607D8B" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search customer name or phone..."
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        {showItemTabs ? (
          <View style={styles.filterRow}>
            {['ALL', 'ONION', 'CEREAL'].map((tab) => {
              const active = itemFilter === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                  onPress={() => setItemFilter(tab)}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      active && styles.filterPillTextActive,
                    ]}
                  >
                    {tab === 'ALL' ? 'All' : tab === 'ONION' ? 'Onions' : 'Cereals'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        {/* Customer List */}
        <View style={styles.listSection}>
          <View style={styles.listHeader}>
            <Text style={styles.listTitle}>Customers</Text>
            <Text style={styles.customerCount}>
              {filteredCustomers.length} shown
            </Text>
          </View>

          {filteredCustomers.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>
                No matching customers in this category.
              </Text>
            </View>
          ) : (
            filteredCustomers.map((customer) => {
              const overLimit = isOverLimit(customer);
              return (
                <TouchableOpacity
                  key={customer.id}
                  style={[
                    styles.customerCard,
                    overLimit && styles.customerCardWarning,
                  ]}
                  onPress={() => router.push(`/customer/${customer.id}`)}
                >
                  <View style={styles.custInfo}>
                    <View style={styles.custNameRow}>
                      <Text style={styles.custName}>{customer.name}</Text>
                      {overLimit ? (
                        <Ionicons
                          name="alert-circle"
                          size={16}
                          color="#C62828"
                        />
                      ) : null}
                    </View>
                    <Text style={styles.custPhone}>
                      {customer.phone || 'No phone'}
                    </Text>
                  </View>
                  <View style={styles.custBalanceContainer}>
                    <Text
                      style={[
                        styles.custBalance,
                        overLimit && styles.custBalanceWarning,
                      ]}
                    >
                      {maskMoney(customer.current_balance)}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color="#9E9E9E"
                    />
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FA' },
  content: { paddingBottom: 36 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 48,
    paddingBottom: 16,
    backgroundColor: '#fff',
    elevation: 2,
  },
  backBtn: { padding: 6 },
  headerCenter: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  headerTitle: { fontSize: 19, fontWeight: 'bold', color: '#1A237E' },
  headerSubtitle: { fontSize: 11, color: '#78909C', marginTop: 2 },
  privacyBtn: {
    backgroundColor: '#F1F3F5',
    padding: 8,
    borderRadius: 10,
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
    marginHorizontal: 20,
    marginTop: 16,
  },
  errorText: { flex: 1, color: '#B71C1C', fontSize: 13 },
  summaryCard: {
    backgroundColor: '#1A237E',
    margin: 20,
    padding: 22,
    borderRadius: 20,
    alignItems: 'center',
    elevation: 4,
  },
  summaryLabel: { color: '#C5CAE9', fontSize: 13, marginBottom: 6 },
  summaryValue: { color: '#fff', fontSize: 28, fontWeight: 'bold' },
  subMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.18)',
  },
  subMetric: { flex: 1, alignItems: 'center' },
  subMetricDivider: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  subMetricLabel: { color: '#C5CAE9', fontSize: 11 },
  subMetricValue: { color: '#fff', fontSize: 14, fontWeight: '700', marginTop: 2 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    marginHorizontal: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 15, color: '#263238' },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 16,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#ECEFF1',
  },
  filterPillActive: { backgroundColor: '#1A237E' },
  filterPillText: { fontSize: 13, fontWeight: '600', color: '#455A64' },
  filterPillTextActive: { color: '#fff' },
  listSection: { paddingHorizontal: 20 },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  listTitle: { fontSize: 18, fontWeight: 'bold', color: '#263238' },
  customerCount: { fontSize: 13, color: '#607D8B' },
  customerCard: {
    backgroundColor: '#fff',
    padding: 15,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    elevation: 1,
    borderWidth: 1,
    borderColor: '#ECEFF1',
  },
  customerCardWarning: { borderColor: '#EF9A9A' },
  custInfo: { flex: 1 },
  custNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  custName: { fontSize: 16, fontWeight: '600', color: '#263238' },
  custPhone: { fontSize: 13, color: '#78909C', marginTop: 2 },
  custBalanceContainer: { flexDirection: 'row', alignItems: 'center' },
  custBalance: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1A237E',
    marginRight: 8,
  },
  custBalanceWarning: { color: '#C62828' },
  emptyState: { alignItems: 'center', marginTop: 32 },
  emptyText: { color: '#78909C', fontSize: 15 },
});