import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Big from 'big.js';
import apiClient from '../api/client';
import { MoneyMath } from '../utils/math';

const ENTRY_TYPES = [
  { key: 'DEBT', label: 'Debt (+)', color: '#C62828', bg: '#FFEBEE' },
  { key: 'PAYMENT', label: 'Payment (-)', color: '#1B5E20', bg: '#E8F5E9' },
  { key: 'DISCOUNT', label: 'Discount (-)', color: '#E65100', bg: '#FFF3E0' },
];

const QUICK_AMOUNTS = ['500', '1000', '2000', '5000'];
const QUICK_ITEMS = ['Maize', 'Beans', 'Red Onion', 'White Onion'];

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDrfError(data) {
  if (!data) return 'Could not save entry.';
  if (typeof data === 'string') return data;
  if (data.detail) return data.detail;
  if (typeof data === 'object') {
    return Object.entries(data)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
      .join('\n');
  }
  return 'Could not save entry.';
}

export default function QuickRecordModal({
  visible,
  customers = [],
  initialCustomer = null,
  initialType = 'DEBT',
  warnOnCreditLimit = true,
  showItemField = true,
  onClose,
  onSuccess,
}) {
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [entryType, setEntryType] = useState(initialType);
  const [amount, setAmount] = useState('');
  const [itemName, setItemName] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setSelectedCustomerId(initialCustomer?.id ?? customers[0]?.id ?? null);
      setCustomerSearch('');
      setEntryType(initialType);
      setAmount('');
      setItemName('');
      setNotes('');
      setError('');
    }
  }, [visible, initialCustomer, initialType, customers]);

  const activeCustomer = useMemo(
    () =>
      initialCustomer ??
      customers.find((c) => c.id === selectedCustomerId) ??
      null,
    [initialCustomer, customers, selectedCustomerId]
  );

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 8);
    return customers
      .filter(
        (c) =>
          c.name?.toLowerCase().includes(q) ||
          c.phone?.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [customers, customerSearch]);

  const parsedAmount = useMemo(() => {
    const raw = amount.trim();
    if (!raw) return null;
    try {
      const b = new Big(raw);
      return b.gt(0) ? b : null;
    } catch {
      return null;
    }
  }, [amount]);

  const projectedBalance = useMemo(() => {
    if (!activeCustomer || !parsedAmount) return null;
    const current = activeCustomer.current_balance ?? '0.00';
    if (entryType === 'DEBT') {
      return MoneyMath.add(current, parsedAmount.toFixed(2));
    }
    return MoneyMath.subtract(current, parsedAmount.toFixed(2));
  }, [activeCustomer, parsedAmount, entryType]);

  const exceedsLimit = useMemo(() => {
    if (!warnOnCreditLimit || entryType !== 'DEBT' || !activeCustomer || !projectedBalance) {
      return false;
    }
    const limit = activeCustomer.credit_limit ?? '0.00';
    return (
      MoneyMath.compare(limit, '0') > 0 &&
      MoneyMath.compare(projectedBalance, limit) > 0
    );
  }, [warnOnCreditLimit, entryType, activeCustomer, projectedBalance]);

  const submitEntry = async () => {
    if (!activeCustomer?.id) {
      setError('Pick a customer first.');
      return;
    }
    if (!parsedAmount) {
      setError('Enter an amount greater than 0.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const payload = {
        customer: activeCustomer.id,
        entry_type: entryType,
        amount: parsedAmount.toFixed(2),
        date: getTodayIsoDate(),
        notes: notes.trim(),
      };
      if (entryType === 'DEBT' && itemName.trim()) {
        const itemPrefix = `Item: ${itemName.trim()}`;
        payload.notes = payload.notes ? `${itemPrefix} — ${payload.notes}` : itemPrefix;
      }
      await apiClient.post('/ledger/', payload);
      await onSuccess?.();
      onClose();
    } catch (err) {
      setError(formatDrfError(err.response?.data));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSave = () => {
    if (exceedsLimit) {
      Alert.alert(
        'Credit Limit Warning',
        `New balance will be ${MoneyMath.format(
          projectedBalance
        )} (limit: ${MoneyMath.format(activeCustomer.credit_limit)}). Save anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Save Anyway', style: 'destructive', onPress: submitEntry },
        ]
      );
      return;
    }
    submitEntry();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.sheet}
          contentContainerStyle={styles.sheetContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Quick Record</Text>
              <Text style={styles.subtitle}>
                {activeCustomer
                  ? `${activeCustomer.name} · Bal ${MoneyMath.format(
                      activeCustomer.current_balance ?? '0.00'
                    )}`
                  : 'Select a customer to log'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} disabled={submitting}>
              <Ionicons name="close" size={24} color="#455A64" />
            </TouchableOpacity>
          </View>

          {/* Type pills */}
          <View style={styles.row}>
            {ENTRY_TYPES.map((t) => {
              const active = entryType === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  style={[
                    styles.typeBtn,
                    active && { backgroundColor: t.bg, borderColor: t.color },
                  ]}
                  onPress={() => {
                    setEntryType(t.key);
                    setError('');
                  }}
                >
                  <Text
                    style={[
                      styles.typeText,
                      active && { color: t.color, fontWeight: '700' },
                    ]}
                  >
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Customer picker when not locked to one customer */}
          {!initialCustomer ? (
            <View style={styles.block}>
              <Text style={styles.label}>Customer</Text>
              <TextInput
                style={styles.input}
                placeholder="Search customer name or phone..."
                value={customerSearch}
                onChangeText={setCustomerSearch}
              />
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.chips}>
                  {filteredCustomers.map((c) => {
                    const selected = c.id === activeCustomer?.id;
                    return (
                      <TouchableOpacity
                        key={c.id}
                        style={[styles.chip, selected && styles.chipActive]}
                        onPress={() => setSelectedCustomerId(c.id)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            selected && styles.chipTextActive,
                          ]}
                        >
                          {c.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>
            </View>
          ) : null}

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {/* Amount + quick chips */}
          <Text style={styles.label}>Amount (KES)</Text>
          <TextInput
            style={styles.amountInput}
            placeholder="0.00"
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={setAmount}
            autoFocus
          />

          <View style={styles.chips}>
            {QUICK_AMOUNTS.map((amt) => (
              <TouchableOpacity
                key={amt}
                style={styles.chip}
                onPress={() => setAmount(amt)}
              >
                <Text style={styles.chipText}>+{amt}</Text>
              </TouchableOpacity>
            ))}
            {activeCustomer &&
            entryType !== 'DEBT' &&
            MoneyMath.compare(activeCustomer.current_balance ?? '0', '0') > 0 ? (
              <TouchableOpacity
                style={styles.chip}
                onPress={() =>
                  setAmount(String(activeCustomer.current_balance))
                }
              >
                <Text style={styles.chipText}>Full Balance</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {projectedBalance ? (
            <Text style={[styles.projected, exceedsLimit && styles.projectedWarn]}>
              Projected balance: {MoneyMath.format(projectedBalance)}
              {exceedsLimit ? ' (over credit limit)' : ''}
            </Text>
          ) : null}

          {/* Optional commodity chips */}
          {showItemField && entryType === 'DEBT' ? (
            <View style={styles.block}>
              <Text style={styles.label}>Commodity (optional)</Text>
              <View style={styles.chips}>
                {QUICK_ITEMS.map((item) => (
                  <TouchableOpacity
                    key={item}
                    style={[
                      styles.chip,
                      itemName === item && styles.chipActive,
                    ]}
                    onPress={() =>
                      setItemName((prev) => (prev === item ? '' : item))
                    }
                  >
                    <Text
                      style={[
                        styles.chipText,
                        itemName === item && styles.chipTextActive,
                      ]}
                    >
                      {item}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}

          <Text style={styles.label}>Notes (optional)</Text>
          <TextInput
            style={styles.input}
            placeholder="M-Pesa code or sack count..."
            value={notes}
            onChangeText={setNotes}
          />

          <TouchableOpacity
            style={[styles.saveBtn, submitting && { opacity: 0.65 }]}
            onPress={handleSave}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.saveText}>Save {entryType}</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '90%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
  },
  sheetContent: { padding: 20, paddingBottom: 34 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 20, fontWeight: 'bold', color: '#1A237E' },
  subtitle: { fontSize: 13, color: '#607D8B', marginTop: 2 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  typeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD8DC',
    alignItems: 'center',
  },
  typeText: { fontSize: 12, color: '#455A64', fontWeight: '600' },
  block: { marginBottom: 12 },
  label: { fontSize: 13, fontWeight: '600', color: '#37474F', marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: '#CFD8DC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    backgroundColor: '#FAFAFA',
    marginBottom: 8,
  },
  amountInput: {
    borderWidth: 1.5,
    borderColor: '#1A237E',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 22,
    fontWeight: '700',
    color: '#1A237E',
    backgroundColor: '#F8F9FA',
    marginBottom: 10,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#ECEFF1',
  },
  chipActive: { backgroundColor: '#1A237E' },
  chipText: { fontSize: 13, fontWeight: '600', color: '#37474F' },
  chipTextActive: { color: '#fff' },
  projected: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1B5E20',
    marginBottom: 12,
  },
  projectedWarn: { color: '#C62828' },
  errorBox: {
    backgroundColor: '#FFEBEE',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  errorText: { color: '#B71C1C', fontSize: 13 },
  saveBtn: {
    backgroundColor: '#1A237E',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});