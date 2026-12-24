import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import apiClient from '../../src/api/client';
import QuickRecordModal from '../../src/components/QuickRecordModal';
import { MoneyMath } from '../../src/utils/math';

const PREFS_STORAGE_KEY = 'ledger_settings_v1';

function normalizeList(payload) {
  return Array.isArray(payload) ? payload : payload?.results ?? [];
}

const ENTRY_FILTERS = ['ALL', 'DEBT', 'PAYMENT', 'DISCOUNT'];

const ENTRY_META = {
  DEBT: { label: 'Debt', color: '#C62828', bg: '#FFEBEE', sign: '+' },
  PAYMENT: { label: 'Payment', color: '#1B5E20', bg: '#E8F5E9', sign: '-' },
  DISCOUNT: { label: 'Discount', color: '#E65100', bg: '#FFF3E0', sign: '-' },
};

export default function CustomerLedgerScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [customer, setCustomer] = useState(null);
  const [entries, setEntries] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [showBalances, setShowBalances] = useState(true);
  const [includePhone, setIncludePhone] = useState(true);
  const [prefs, setPrefs] = useState({
    warnOnCreditLimit: true,
    showItemFieldInModal: true,
  });
  const [modalVisible, setModalVisible] = useState(false);
  const [modalType, setModalType] = useState('DEBT');

  useEffect(() => {
    SecureStore.getItemAsync(PREFS_STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        setShowBalances(!parsed.hideBalancesOnOpen);
        setIncludePhone(parsed.includePhoneInStatement ?? true);
        setPrefs({
          warnOnCreditLimit: parsed.warnOnCreditLimit ?? true,
          showItemFieldInModal: parsed.showItemFieldInModal ?? true,
        });
      })
      .catch(() => {});
  }, []);

  const fetchCustomerLedger = useCallback(
    async (isRefresh = false) => {
      if (!id) return;

      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError('');

      try {
        const [customerRes, ledgerRes] = await Promise.all([
          apiClient.get(`/customers/${id}/`),
          apiClient.get(`/ledger/?customer=${id}`),
        ]);

        setCustomer(customerRes.data);
        setEntries(normalizeList(ledgerRes.data));
      } catch (err) {
        setError(
          err.response?.data?.detail ||
            'Could not load customer ledger. Pull down to retry.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id]
  );

  useEffect(() => {
    fetchCustomerLedger(false);
  }, [fetchCustomerLedger]);

  const isOverLimit = useMemo(() => {
    if (!customer) return false;
    const bal = customer.current_balance ?? '0.00';
    const limit = customer.credit_limit ?? '0.00';
    return MoneyMath.compare(limit, '0') > 0 && MoneyMath.compare(bal, limit) > 0;
  }, [customer]);

  const entriesWithRunningBalance = useMemo(() => {
    const ordered = [...entries].sort((a, b) => {
      const dateCmp = String(a.date ?? '').localeCompare(String(b.date ?? ''));
      if (dateCmp !== 0) return dateCmp;
      return Number(a.id ?? 0) - Number(b.id ?? 0);
    });

    let running = '0.00';
    const computed = ordered.map((entry) => {
      const amt = entry.amount ?? '0.00';
      if (entry.entry_type === 'DEBT') {
        running = MoneyMath.add(running, amt);
      } else {
        running = MoneyMath.subtract(running, amt);
      }
      return {
        ...entry,
        resolvedRunningBalance:
          entry.running_balance !== undefined && entry.running_balance !== null
            ? entry.running_balance
            : running,
      };
    });

    return computed.reverse();
  }, [entries]);

  const visibleEntries = useMemo(() => {
    if (filter === 'ALL') return entriesWithRunningBalance;
    return entriesWithRunningBalance.filter((e) => e.entry_type === filter);
  }, [entriesWithRunningBalance, filter]);

  const maskMoney = (amount) =>
    showBalances ? MoneyMath.format(amount ?? '0.00') : '••••••';

  const handleShareStatement = async () => {
    if (!customer) return;
    const formattedBalance = MoneyMath.format(customer.current_balance ?? '0.00');
    const message = [
      `Statement — ${customer.name}`,
      includePhone && customer.phone ? `Phone: ${customer.phone}` : null,
      `Current Balance: ${formattedBalance}`,
      `Entries recorded: ${entries.length}`,
    ]
      .filter(Boolean)
      .join('\n');

    await Share.share({ message });
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#1A237E" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={24} color="#1A237E" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {customer?.name || 'Customer Ledger'}
          </Text>
          <Text style={styles.headerSub}>
            {customer?.phone || 'No phone on file'}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => setShowBalances((prev) => !prev)}
          >
            <Ionicons
              name={showBalances ? 'eye-off' : 'eye'}
              size={22}
              color="#1A237E"
            />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconBtn} onPress={handleShareStatement}>
            <Ionicons name="share-social-outline" size={22} color="#1A237E" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchCustomerLedger(true)}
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

        <View
          style={[styles.balanceCard, isOverLimit && styles.balanceCardWarning]}
        >
          <Text style={styles.balanceLabel}>Current Balance</Text>
          <Text style={styles.balanceValue}>
            {maskMoney(customer?.current_balance)}
          </Text>
          <Text style={styles.limitText}>
            Credit Limit: {maskMoney(customer?.credit_limit)}
          </Text>
          {isOverLimit ? (
            <View style={styles.warningPill}>
              <Ionicons name="alert-circle" size={15} color="#FFCDD2" />
              <Text style={styles.warningText}>Above credit limit</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.quickButtonsRow}>
          <TouchableOpacity
            style={[styles.quickBtn, { backgroundColor: '#C62828' }]}
            onPress={() => {
              setModalType('DEBT');
              setModalVisible(true);
            }}
          >
            <Text style={styles.quickBtnText}>+ Debt</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.quickBtn, { backgroundColor: '#1B5E20' }]}
            onPress={() => {
              setModalType('PAYMENT');
              setModalVisible(true);
            }}
          >
            <Text style={styles.quickBtnText}>- Payment</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {ENTRY_FILTERS.map((tab) => {
            const active = filter === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setFilter(tab)}
              >
                <Text
                  style={[
                    styles.filterText,
                    active && styles.filterTextActive,
                  ]}
                >
                  {tab === 'ALL' ? 'All' : ENTRY_META[tab].label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={styles.sectionTitle}>
          Transactions ({visibleEntries.length})
        </Text>

        {visibleEntries.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              No ledger entries match this filter.
            </Text>
          </View>
        ) : (
          visibleEntries.map((entry) => {
            const meta = ENTRY_META[entry.entry_type] ?? {
              label: entry.entry_type || 'Entry',
              color: '#37474F',
              bg: '#ECEFF1',
              sign: '',
            };
            return (
              <View key={entry.id} style={styles.entryCard}>
                <View style={styles.entryTop}>
                  <View style={[styles.badge, { backgroundColor: meta.bg }]}>
                    <Text style={[styles.badgeText, { color: meta.color }]}>
                      {meta.label}
                    </Text>
                  </View>
                  <Text style={styles.entryDate}>{entry.date || '—'}</Text>
                </View>

                {entry.notes ? (
                  <Text style={styles.entryNotes}>{entry.notes}</Text>
                ) : null}

                <View style={styles.entryBottom}>
                  <Text style={[styles.entryAmount, { color: meta.color }]}>
                    {meta.sign}
                    {maskMoney(entry.amount)}
                  </Text>
                  <Text style={styles.runningBalance}>
                    Bal: {maskMoney(entry.resolvedRunningBalance)}
                  </Text>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      <QuickRecordModal
        visible={modalVisible}
        initialCustomer={customer}
        initialType={modalType}
        warnOnCreditLimit={prefs.warnOnCreditLimit}
        showItemField={prefs.showItemFieldInModal}
        onClose={() => setModalVisible(false)}
        onSuccess={() => fetchCustomerLedger(true)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FA' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 48,
    paddingBottom: 14,
    backgroundColor: '#fff',
    elevation: 2,
  },
  headerCenter: { flex: 1, paddingHorizontal: 10 },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: '#1A237E' },
  headerSub: { fontSize: 12, color: '#78909C' },
  headerActions: { flexDirection: 'row', gap: 4 },
  iconBtn: { padding: 8 },
  content: { padding: 18, paddingBottom: 40 },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFEBEE',
    borderColor: '#EF9A9A',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { flex: 1, color: '#B71C1C', fontSize: 13 },
  balanceCard: {
    backgroundColor: '#1A237E',
    borderRadius: 20,
    padding: 22,
    alignItems: 'center',
    marginBottom: 14,
  },
  balanceCardWarning: { backgroundColor: '#8E0000' },
  balanceLabel: { color: '#C5CAE9', fontSize: 13 },
  balanceValue: {
    color: '#fff',
    fontSize: 30,
    fontWeight: 'bold',
    marginTop: 4,
  },
  limitText: { color: '#E8EAF6', fontSize: 12, marginTop: 6 },
  warningPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
    backgroundColor: 'rgba(0,0,0,0.22)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  warningText: { color: '#FFCDD2', fontSize: 12, fontWeight: '600' },
  quickButtonsRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  quickBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  quickBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  filterRow: { gap: 8, paddingBottom: 14 },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#ECEFF1',
  },
  filterPillActive: { backgroundColor: '#1A237E' },
  filterText: { fontSize: 13, fontWeight: '600', color: '#455A64' },
  filterTextActive: { color: '#fff' },
  sectionTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#263238',
    marginBottom: 12,
  },
  entryCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#ECEFF1',
  },
  entryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  entryDate: { fontSize: 12, color: '#78909C' },
  entryNotes: { fontSize: 13, color: '#455A64', marginTop: 8 },
  entryBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: 10,
  },
  entryAmount: { fontSize: 16, fontWeight: 'bold' },
  runningBalance: { fontSize: 12, color: '#607D8B', fontWeight: '600' },
  emptyCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECEFF1',
  },
  emptyText: { color: '#78909C', fontSize: 14 },
});