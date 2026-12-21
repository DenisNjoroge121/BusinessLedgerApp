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
import { useRouter } from 'expo-router';
import Big from 'big.js';
import apiClient from '../src/api/client';
import { MoneyMath } from '../src/utils/math';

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

export default function CustomersScreen() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [customers, setCustomers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState('ALL');
  const [search, setSearch] = useState('');
  const [showBalances, setShowBalances] = useState(true);

  // Add Customer Modal state
  const [addVisible, setAddVisible] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [creditLimit, setCreditLimit] = useState('0.00');
  const [categoryId, setCategoryId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const fetchCustomersData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    try {
      const [custRes, catRes] = await Promise.all([
        apiClient.get('/customers/'),
        apiClient.get('/categories/'),
      ]);
      const custList = normalizeList(custRes.data);
      const catList = normalizeList(catRes.data);
      setCustomers(custList);
      setCategories(catList);
      setCategoryId((prev) => prev ?? catList[0]?.id ?? null);
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          'Could not load customers. Pull down to retry.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchCustomersData(false);
  }, [fetchCustomersData]);

  const categoryMap = useMemo(() => {
    const map = {};
    for (const c of categories) map[c.id] = c;
    return map;
  }, [categories]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      const matchesCat =
        selectedCategoryId === 'ALL' || c.category === selectedCategoryId;
      const matchesSearch =
        !q ||
        c.name?.toLowerCase().includes(q) ||
        c.phone?.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [customers, selectedCategoryId, search]);

  const totalFilteredBalance = useMemo(() => {
    let sum = '0.00';
    for (const c of filteredCustomers) {
      sum = MoneyMath.add(sum, c.current_balance ?? '0.00');
    }
    return sum;
  }, [filteredCustomers]);

  const isOverLimit = (c) => {
    try {
      const bal = new Big(c.current_balance ?? '0');
      const limit = new Big(c.credit_limit ?? '0');
      return limit.gt(0) && bal.gt(limit);
    } catch {
      return false;
    }
  };

  const handleCreateCustomer = async () => {
    if (!name.trim()) {
      setFormError('Customer name is required.');
      return;
    }
    if (!categoryId) {
      setFormError('Select a business category first.');
      return;
    }

    let formattedLimit = '0.00';
    try {
      const b = new Big((creditLimit || '0').trim());
      if (b.lt(0)) {
        setFormError('Credit limit cannot be negative.');
        return;
      }
      formattedLimit = b.toFixed(2);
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
        category: categoryId,
        credit_limit: formattedLimit,
      });
      setName('');
      setPhone('');
      setCreditLimit('0.00');
      setAddVisible(false);
      await fetchCustomersData(true);
    } catch (err) {
      setFormError(formatDrfError(err.response?.data));
    } finally {
      setSaving(false);
    }
  };

  const maskMoney = (amt) =>
    showBalances ? MoneyMath.format(amt ?? '0.00') : '••••••';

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
          <Text style={styles.headerTitle}>All Customers</Text>
          <Text style={styles.headerSub}>
            {filteredCustomers.length} shown · {maskMoney(totalFilteredBalance)}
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
            onRefresh={() => fetchCustomersData(true)}
            colors={['#1A237E']}
          />
        }
      >
        {error ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color="#607D8B" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by name or phone..."
            value={search}
            onChangeText={setSearch}
          />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <TouchableOpacity
            style={[
              styles.pill,
              selectedCategoryId === 'ALL' && styles.pillActive,
            ]}
            onPress={() => setSelectedCategoryId('ALL')}
          >
            <Text
              style={[
                styles.pillText,
                selectedCategoryId === 'ALL' && styles.pillTextActive,
              ]}
            >
              All
            </Text>
          </TouchableOpacity>
          {categories.map((cat) => {
            const active = selectedCategoryId === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                style={[styles.pill, active && styles.pillActive]}
                onPress={() => setSelectedCategoryId(cat.id)}
              >
                <Text
                  style={[styles.pillText, active && styles.pillTextActive]}
                >
                  {cat.icon ? `${cat.icon} ` : ''}
                  {cat.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {filteredCustomers.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No customers match your filter.</Text>
          </View>
        ) : (
          filteredCustomers.map((customer) => {
            const over = isOverLimit(customer);
            const cat = categoryMap[customer.category];
            return (
              <TouchableOpacity
                key={customer.id}
                style={[styles.card, over && styles.cardWarn]}
                onPress={() => router.push(`/customer/${customer.id}`)}
              >
                <View style={styles.cardMain}>
                  <View style={styles.nameRow}>
                    <Text style={styles.name}>{customer.name}</Text>
                    {over ? (
                      <Ionicons name="alert-circle" size={16} color="#C62828" />
                    ) : null}
                  </View>
                  <Text style={styles.meta}>
                    {customer.phone || 'No phone'}
                    {cat ? ` · ${cat.name}` : ''}
                  </Text>
                </View>
                <Text style={[styles.balance, over && styles.balanceWarn]}>
                  {maskMoney(customer.current_balance)}
                </Text>
                <Ionicons name="chevron-forward" size={18} color="#9E9E9E" />
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      <TouchableOpacity
        style={styles.fab}
        onPress={() => {
          setFormError('');
          setAddVisible(true);
        }}
        accessibilityLabel="Add customer"
      >
        <Ionicons name="person-add" size={24} color="#fff" />
      </TouchableOpacity>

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

            <Text style={styles.label}>Name</Text>
            <TextInput
              style={styles.input}
              placeholder="Customer full name"
              value={name}
              onChangeText={setName}
            />

            <Text style={styles.label}>Phone (optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="0712345678"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />

            <Text style={styles.label}>Credit Limit (KES)</Text>
            <TextInput
              style={styles.input}
              placeholder="0.00"
              keyboardType="decimal-pad"
              value={creditLimit}
              onChangeText={setCreditLimit}
            />

            <Text style={styles.label}>Category</Text>
            <View style={styles.catChoiceRow}>
              {categories.map((cat) => {
                const selected = categoryId === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    style={[
                      styles.catChoice,
                      selected && styles.catChoiceActive,
                    ]}
                    onPress={() => setCategoryId(cat.id)}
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
  content: { padding: 18, paddingBottom: 100 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 15, color: '#263238' },
  filterRow: { gap: 8, paddingBottom: 14 },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#ECEFF1',
  },
  pillActive: { backgroundColor: '#1A237E' },
  pillText: { fontSize: 13, fontWeight: '600', color: '#455A64' },
  pillTextActive: { color: '#fff' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 15,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#ECEFF1',
  },
  cardWarn: { borderColor: '#EF9A9A' },
  cardMain: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 16, fontWeight: '600', color: '#263238' },
  meta: { fontSize: 12, color: '#78909C', marginTop: 2 },
  balance: { fontSize: 15, fontWeight: '700', color: '#1A237E', marginRight: 6 },
  balanceWarn: { color: '#C62828' },
  emptyCard: {
    backgroundColor: '#fff',
    padding: 24,
    borderRadius: 14,
    alignItems: 'center',
  },
  emptyText: { color: '#78909C', fontSize: 14 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#1A237E',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
  },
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
    paddingBottom: 28,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#1A237E' },
  label: { fontSize: 13, fontWeight: '600', color: '#37474F', marginBottom: 6 },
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
  catChoiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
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
  saveText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  errorBanner: {
    backgroundColor: '#FFEBEE',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  errorText: { color: '#B71C1C', fontSize: 13 },
});