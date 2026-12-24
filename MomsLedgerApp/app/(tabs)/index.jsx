import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import Big from 'big.js';
import apiClient from '../../src/api/client';
import QuickRecordModal from '../../src/components/QuickRecordModal';
import { useAuthStore } from '../../src/store/authStore';
import { MoneyMath } from '../../src/utils/math';

const PREFS_STORAGE_KEY = 'ledger_settings_v1';

const DEFAULT_PREFS = {
  hideBalancesOnOpen: true,
  warnOnCreditLimit: true,
  showItemFieldInModal: true,
};

function getTodayIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeList(payload) {
  return Array.isArray(payload) ? payload : payload?.results ?? [];
}

function formatDrfError(data) {
  if (!data) return 'Could not save customer.';
  if (typeof data === 'string') return data;
  if (data.detail) return data.detail;
  if (typeof data === 'object') {
    return Object.entries(data)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
      .join('\n');
  }
  return 'Could not save customer.';
}

export default function DashboardScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [categories, setCategories] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [ledgerEntries, setLedgerEntries] = useState([]);
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [showBalances, setShowBalances] = useState(false);
  const [prefsApplied, setPrefsApplied] = useState(false);

  // Quick Record modal state
  const [quickRecordVisible, setQuickRecordVisible] = useState(false);
  const [quickRecordType, setQuickRecordType] = useState('DEBT');

  // Inline Add Customer modal state
  const [addCustomerVisible, setAddCustomerVisible] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custLimit, setCustLimit] = useState('0.00');
  const [custCategoryId, setCustCategoryId] = useState(null);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerFormError, setCustomerFormError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const raw = await SecureStore.getItemAsync(PREFS_STORAGE_KEY);
        if (active && raw) {
          const parsed = { ...DEFAULT_PREFS, ...JSON.parse(raw) };
          setPrefs(parsed);
          setShowBalances(!parsed.hideBalancesOnOpen);
        }
      } catch {
        // Keep defaults
      } finally {
        if (active) setPrefsApplied(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const fetchDashboardData = useCallback(
    async ({ isRefresh = false, silent = false } = {}) => {
      if (isRefresh) {
        setRefreshing(true);
      } else if (!silent) {
        setLoading(true);
      }
      setError('');

      try {
        const [catResult, custResult, ledgerResult] = await Promise.allSettled([
          apiClient.get('/categories/'),
          apiClient.get('/customers/'),
          apiClient.get('/ledger/'),
        ]);

        const failedEndpoints = [];

        if (catResult.status === 'fulfilled') {
          const catList = normalizeList(catResult.value.data);
          setCategories(catList);
          setCustCategoryId((prev) => prev ?? catList[0]?.id ?? null);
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
            `Could not load: ${failedEndpoints.join(', ')}. Pull down to retry.`
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useFocusEffect(
    useCallback(() => {
      fetchDashboardData({ silent: categories.length > 0 || customers.length > 0 });
    }, [fetchDashboardData, categories.length, customers.length])
  );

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
      if (
        MoneyMath.compare(limit, '0') > 0 &&
        MoneyMath.compare(bal, limit) > 0
      ) {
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

  const openQuickRecord = (type = 'DEBT') => {
    setQuickRecordType(type);
    setQuickRecordVisible(true);
  };

  const openAddCustomerModal = () => {
    setCustomerFormError('');
    setCustName('');
    setCustPhone('');
    setCustLimit('0.00');
    setCustCategoryId((prev) => prev ?? categories[0]?.id ?? null);
    setAddCustomerVisible(true);
  };

  const handleCreateCustomer = async () => {
    if (!custName.trim()) {
      setCustomerFormError('Customer name is required.');
      return;
    }
    if (!custCategoryId) {
      setCustomerFormError('Create or select a business category first.');
      return;
    }

    let formattedLimit = '0.00';
    try {
      const b = new Big((custLimit || '0').trim());
      if (b.lt(0)) {
        setCustomerFormError('Credit limit cannot be negative.');
        return;
      }
      formattedLimit = b.toFixed(2);
    } catch {
      setCustomerFormError('Enter a valid credit limit.');
      return;
    }

    setSavingCustomer(true);
    setCustomerFormError('');
    try {
      await apiClient.post('/customers/', {
        name: custName.trim(),
        phone: custPhone.trim(),
        category: custCategoryId,
        credit_limit: formattedLimit,
      });
      setAddCustomerVisible(false);
      await fetchDashboardData({ isRefresh: true });
    } catch (err) {
      setCustomerFormError(formatDrfError(err.response?.data));
    } finally {
      setSavingCustomer(false);
    }
  };

  if (loading && !prefsApplied) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#1A237E" />
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#1A237E" />
      </View>
    );
  }

  const displayName = user?.first_name || user?.username || 'Mom';

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchDashboardData({ isRefresh: true })}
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

        {/* Primary Entry Actions */}
        <View style={styles.primaryActionsRow}>
          <TouchableOpacity
            style={[styles.primaryActionBtn, { backgroundColor: '#C62828' }]}
            onPress={() => openQuickRecord('DEBT')}
          >
            <Ionicons name="add-circle-outline" size={20} color="#fff" />
            <Text style={styles.primaryActionText}>Record Debt</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.primaryActionBtn, { backgroundColor: '#1B5E20' }]}
            onPress={() => openQuickRecord('PAYMENT')}
          >
            <Ionicons name="cash-outline" size={20} color="#fff" />
            <Text style={styles.primaryActionText}>Record Payment</Text>
          </TouchableOpacity>
        </View>

        {/* Secondary Navigation & Alerts */}
        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.actionChip}
            onPress={() => router.push('/customers')}
          >
            <Ionicons name="people-outline" size={18} color="#1A237E" />
            <Text style={styles.actionChipText}>All Customers</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionChip}
            onPress={openAddCustomerModal}
          >
            <Ionicons name="person-add-outline" size={18} color="#1A237E" />
            <Text style={styles.actionChipText}>New Customer</Text>
          </TouchableOpacity>

          {flaggedCustomerCount > 0 ? (
            <View style={styles.alertChip}>
              <Ionicons name="alert-circle" size={18} color="#C62828" />
              <Text style={styles.alertChipText}>
                {flaggedCustomerCount} over limit
              </Text>
            </View>
          ) : null}
        </View>

        {/* Category Cards */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Business Categories</Text>
            <TouchableOpacity onPress={() => router.push('/(tabs)/settings')}>
              <Text style={styles.sectionLink}>+ Add</Text>
            </TouchableOpacity>
          </View>

          {categories.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No categories yet</Text>
              <Text style={styles.emptySubtitle}>
                Add a category in Settings to start tracking debts and customers.
              </Text>
              <TouchableOpacity
                style={styles.emptyBtn}
                onPress={() => router.push('/(tabs)/settings')}
              >
                <Text style={styles.emptyBtnText}>Go to Settings</Text>
              </TouchableOpacity>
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
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color="#9E9E9E"
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Quick Record Modal */}
      <QuickRecordModal
        visible={quickRecordVisible}
        customers={customers}
        categories={categories}
        initialType={quickRecordType}
        warnOnCreditLimit={prefs.warnOnCreditLimit}
        showItemField={prefs.showItemFieldInModal}
        onClose={() => setQuickRecordVisible(false)}
        onSuccess={() => fetchDashboardData({ isRefresh: true })}
      />

      {/* Inline Add Customer Modal */}
      <Modal
        visible={addCustomerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAddCustomerVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>New Customer</Text>
              <TouchableOpacity onPress={() => setAddCustomerVisible(false)}>
                <Ionicons name="close" size={24} color="#455A64" />
              </TouchableOpacity>
            </View>

            {customerFormError ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{customerFormError}</Text>
              </View>
            ) : null}

            <Text style={styles.inputLabel}>Customer Name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Mama Wanjiku"
              value={custName}
              onChangeText={setCustName}
            />

            <Text style={styles.inputLabel}>Phone (optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="0712345678"
              keyboardType="phone-pad"
              value={custPhone}
              onChangeText={setCustPhone}
            />

            <Text style={styles.inputLabel}>Credit Limit (KES)</Text>
            <TextInput
              style={styles.input}
              placeholder="0.00"
              keyboardType="decimal-pad"
              value={custLimit}
              onChangeText={setCustLimit}
            />

            <Text style={styles.inputLabel}>Business Category</Text>
            <View style={styles.catChoiceRow}>
              {categories.map((cat) => {
                const selected = custCategoryId === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    style={[
                      styles.catChoice,
                      selected && styles.catChoiceActive,
                    ]}
                    onPress={() => setCustCategoryId(cat.id)}
                  >
                    <Text
                      style={[
                        styles.catChoiceText,
                        selected && styles.catChoiceTextActive,
                      ]}
                    >
                      {cat.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[styles.saveBtn, savingCustomer && { opacity: 0.65 }]}
              onPress={handleCreateCustomer}
              disabled={savingCustomer}
            >
              {savingCustomer ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveBtnText}>Save Customer</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8F9FA' },
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 28,
    marginBottom: 20,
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
    marginBottom: 16,
  },
  errorText: { flex: 1, color: '#B71C1C', fontSize: 13 },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  statCard: {
    flex: 1,
    padding: 16,
    borderRadius: 16,
  },
  statLabel: { fontSize: 12, color: '#455A64', marginBottom: 6 },
  statValue: { fontSize: 18, fontWeight: 'bold', color: '#1A237E' },
  statMeta: { fontSize: 11, color: '#607D8B', marginTop: 6 },
  primaryActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  primaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
  },
  primaryActionText: { color: '#fff', fontWeight: '700', fontSize: 14 },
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
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#263238',
  },
  sectionLink: { fontSize: 14, fontWeight: '700', color: '#1A237E' },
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
    marginBottom: 14,
  },
  emptyBtn: {
    backgroundColor: '#1A237E',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  emptyBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    paddingBottom: 30,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#1A237E' },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#37474F',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#CFD8DC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 12,
    backgroundColor: '#FAFAFA',
  },
  catChoiceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  catChoice: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD8DC',
  },
  catChoiceActive: { backgroundColor: '#1A237E', borderColor: '#1A237E' },
  catChoiceText: { fontSize: 13, color: '#37474F', fontWeight: '600' },
  catChoiceTextActive: { color: '#fff' },
  saveBtn: {
    backgroundColor: '#1A237E',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});