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
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import Big from 'big.js';
import apiClient from '../../src/api/client';
import QuickRecordModal from '../../src/components/QuickRecordModal';
import { MoneyMath } from '../../src/utils/math';

const PREFS_STORAGE_KEY = 'ledger_settings_v1';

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

export default function CategoryDetailScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const numericId = Number(id);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [category, setCategory] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [showBalances, setShowBalances] = useState(true);
  const [prefs, setPrefs] = useState({
    warnOnCreditLimit: true,
    showItemFieldInModal: true,
  });

  const [quickRecordVisible, setQuickRecordVisible] = useState(false);
  const [quickRecordCustomer, setQuickRecordCustomer] = useState(null);

  const [addVisible, setAddVisible] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [creditLimit, setCreditLimit] = useState('0.00');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    SecureStore.getItemAsync(PREFS_STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        setShowBalances(!parsed.hideBalancesOnOpen);
        setPrefs({
          warnOnCreditLimit: parsed.warnOnCreditLimit ?? true,
          showItemFieldInModal: parsed.showItemFieldInModal ?? true,
        });
      })
      .catch(() => {});
  }, []);

  const fetchData = useCallback(
    async (isRefresh = false) => {
      if (!id) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError('');

      try {
        const [catRes, custRes] = await Promise.all([
          apiClient.get(`/categories/${id}/`),
          apiClient.get('/customers/'),
        ]);
        setCategory(catRes.data);
        const allCustomers = normalizeList(custRes.data);
        const scoped = allCustomers.filter(
          (c) => Number(c.category) === numericId || String(c.category) === String(id)
        );
        setCustomers(scoped);
      } catch (err) {
        setError(
          err.response?.data?.detail || 'Could not load category customers.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id, numericId]
  );

  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  const totalPending = useMemo(() => {
    let sum = '0.00';
    for (const c of customers) {
      sum = MoneyMath.add(sum, c.current_balance ?? '0.00');
    }
    return sum;
  }, [customers]);

  const isOverLimit = (c) =>
    MoneyMath.compare(c.credit_limit ?? '0', '0') > 0 &&
    MoneyMath.compare(c.current_balance ?? '0', c.credit_limit ?? '0') > 0;

  const maskMoney = (amt) =>
    showBalances ? MoneyMath.format(amt ?? '0.00') : '••••••';

  const handleCreateCustomer = async () => {
    if (!name.trim()) {
      setFormError('Customer name is required.');
      return;
    }
    let limitStr = '0.00';
    try {
      const b = new Big((creditLimit || '0').trim());
      if (b.lt(0)) {
        setFormError('Credit limit cannot be negative.');
        return;
      }
      limitStr = b.toFixed(2);
    } catch {
      setFormError('Enter a valid credit limit.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      await apiClient.post('/customers/', {
        name: name.trim(),
        phone: phone.trim(),
        category: numericId || id,
        credit_limit: limitStr,
      });
      setName('');
      setPhone('');
      setCreditLimit('0.00');
      setAddVisible(false);
      await fetchData(true);
    } catch (err) {
      setFormError(formatDrfError(err.response?.data));
    } finally {
      setSaving(false);
    }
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
            {category?.icon ? `${category.icon} ` : ''}
            {category?.name || 'Category'}
          </Text>
          <Text style={styles.headerSub}>
            {customers.length} customers · {maskMoney(totalPending)}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => setShowBalances((p) => !p)}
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
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => fetchData(true)}
            colors={['#1A237E']}
          />
        }
      >
        {error ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.primaryAction}
            onPress={() => {
              setQuickRecordCustomer(null);
              setQuickRecordVisible(true);
            }}
          >
            <Ionicons name="add-circle-outline" size={18} color="#fff" />
            <Text style={styles.primaryActionText}>Quick Record</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryAction}
            onPress={() => {
              setFormError('');
              setAddVisible(true);
            }}
          >
            <Ionicons name="person-add-outline" size={18} color="#1A237E" />
            <Text style={styles.secondaryActionText}>Add Customer</Text>
          </TouchableOpacity>
        </View>

        {customers.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              No customers in this category yet.
            </Text>
          </View>
        ) : (
          customers.map((customer) => {
            const over = isOverLimit(customer);
            return (
              <View key={customer.id} style={[styles.card, over && styles.cardWarn]}>
                <TouchableOpacity
                  style={styles.cardMain}
                  onPress={() => router.push(`/customer/${customer.id}`)}
                >
                  <View style={styles.nameRow}>
                    <Text style={styles.name}>{customer.name}</Text>
                    {over ? (
                      <Ionicons name="alert-circle" size={16} color="#C62828" />
                    ) : null}
                  </View>
                  <Text style={styles.phone}>
                    {customer.phone || 'No phone'}
                  </Text>
                </TouchableOpacity>

                <Text style={[styles.balance, over && styles.balanceWarn]}>
                  {maskMoney(customer.current_balance)}
                </Text>

                <TouchableOpacity
                  style={styles.quickBtn}
                  onPress={() => {
                    setQuickRecordCustomer(customer);
                    setQuickRecordVisible(true);
                  }}
                >
                  <Ionicons name="add" size={20} color="#1A237E" />
                </TouchableOpacity>
              </View>
            );
          })
        )}
      </ScrollView>

      <QuickRecordModal
        visible={quickRecordVisible}
        customers={customers}
        categories={category ? [category] : []}
        initialCustomer={quickRecordCustomer}
        defaultCategoryId={numericId || id}
        warnOnCreditLimit={prefs.warnOnCreditLimit}
        showItemField={prefs.showItemFieldInModal}
        onClose={() => setQuickRecordVisible(false)}
        onSuccess={() => fetchData(true)}
      />

      <Modal visible={addVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>New Customer</Text>
              <TouchableOpacity onPress={() => setAddVisible(false)}>
                <Ionicons name="close" size={24} color="#455A64" />
              </TouchableOpacity>
            </View>
            {formError ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{formError}</Text>
              </View>
            ) : null}
            <TextInput
              style={styles.input}
              placeholder="Customer name"
              value={name}
              onChangeText={setName}
            />
            <TextInput
              style={styles.input}
              placeholder="Phone (optional)"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />
            <TextInput
              style={styles.input}
              placeholder="Credit limit (KES)"
              keyboardType="decimal-pad"
              value={creditLimit}
              onChangeText={setCreditLimit}
            />
            <TouchableOpacity
              style={[styles.saveBtn, saving && { opacity: 0.65 }]}
              onPress={handleCreateCustomer}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveText}>Create Customer</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F9FA' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 48,
    paddingBottom: 14,
    backgroundColor: '#fff',
    elevation: 2,
  },
  iconBtn: { padding: 6 },
  headerCenter: { flex: 1, paddingHorizontal: 10 },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: '#1A237E' },
  headerSub: { fontSize: 12, color: '#607D8B' },
  content: { padding: 18, paddingBottom: 36 },
  actionsRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  primaryAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#1A237E',
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryActionText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  secondaryAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#fff',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#C5CAE9',
  },
  secondaryActionText: { color: '#1A237E', fontWeight: '700', fontSize: 14 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#ECEFF1',
  },
  cardWarn: { borderColor: '#EF9A9A' },
  cardMain: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 16, fontWeight: '600', color: '#263238' },
  phone: { fontSize: 12, color: '#78909C', marginTop: 2 },
  balance: { fontSize: 15, fontWeight: '700', color: '#1A237E', marginRight: 8 },
  balanceWarn: { color: '#C62828' },
  quickBtn: {
    padding: 8,
    borderRadius: 10,
    backgroundColor: '#E8EAF6',
  },
  emptyCard: {
    backgroundColor: '#fff',
    padding: 24,
    borderRadius: 14,
    alignItems: 'center',
  },
  emptyText: { color: '#78909C', fontSize: 14 },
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
  saveBtn: {
    backgroundColor: '#1A237E',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  errorBanner: {
    backgroundColor: '#FFEBEE',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  errorText: { color: '#B71C1C', fontSize: 13 },
});