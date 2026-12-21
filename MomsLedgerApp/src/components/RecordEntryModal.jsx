import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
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

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDrfError(data) {
  if (!data) return 'Could not save entry. Check your connection and try again.';
  if (typeof data === 'string') return data;
  if (data.detail) return data.detail;
  if (typeof data === 'object') {
    return Object.entries(data)
      .map(([field, errs]) =>
        `${field}: ${Array.isArray(errs) ? errs.join(', ') : String(errs)}`
      )
      .join('\n');
  }
  return 'Could not save entry.';
}

export default function RecordEntryModal({
  visible,
  customer,
  onClose,
  onSuccess,
}) {
  const [entryType, setEntryType] = useState('DEBT');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getTodayIsoDate());
  const [notes, setNotes] = useState('');
  const [cerealType, setCerealType] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setEntryType('DEBT');
      setAmount('');
      setDate(getTodayIsoDate());
      setNotes('');
      setCerealType('');
      setError('');
    }
  }, [visible]);

  const parsedAmount = useMemo(() => {
    const trimmed = amount.trim();
    if (!trimmed) return null;
    try {
      const b = new Big(trimmed);
      return b.gt(0) ? b : null;
    } catch {
      return null;
    }
  }, [amount]);

  const creditCheck = useMemo(() => {
    if (!customer || !parsedAmount || entryType !== 'DEBT') {
      return { exceeds: false, projectedBalance: null };
    }

    try {
      const current = new Big(customer.current_balance ?? '0');
      const limit = new Big(customer.credit_limit ?? '0');
      const projected = current.plus(parsedAmount);
      return {
        exceeds: limit.gt(0) && projected.gt(limit),
        projectedBalance: projected.toFixed(2),
      };
    } catch {
      return { exceeds: false, projectedBalance: null };
    }
  }, [customer, parsedAmount, entryType]);

  const postEntry = async () => {
    if (!customer?.id || !parsedAmount) return;

    setSubmitting(true);
    setError('');

    const payload = {
      customer: customer.id,
      entry_type: entryType,
      amount: parsedAmount.toFixed(2),
      date: date.trim() || getTodayIsoDate(),
      notes: notes.trim(),
    };

    if (entryType === 'DEBT' && cerealType.trim()) {
        const itemPrefix = `Item: ${cerealType.trim()}`;
        payload.notes = payload.notes ? `${itemPrefix} — ${payload.notes}` : itemPrefix;
    }

    try {
      await apiClient.post('/ledger/', payload);
      await onSuccess?.();
      onClose();
    } catch (err) {
      setError(formatDrfError(err.response?.data));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = () => {
    if (!parsedAmount) {
      setError('Enter a valid amount greater than 0.00.');
      return;
    }

    if (entryType === 'DEBT' && creditCheck.exceeds) {
      Alert.alert(
        'Credit Limit Warning',
        `This debt brings ${customer.name}'s balance to ${MoneyMath.format(
          creditCheck.projectedBalance
        )}, which exceeds their credit limit of ${MoneyMath.format(
          customer.credit_limit ?? '0.00'
        )}. Record anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Record Anyway', style: 'destructive', onPress: postEntry },
        ]
      );
      return;
    }

    postEntry();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <View>
              <Text style={styles.title}>Record Entry</Text>
              <Text style={styles.subtitle}>{customer?.name}</Text>
            </View>
            <TouchableOpacity onPress={onClose} disabled={submitting}>
              <Ionicons name="close" size={24} color="#455A64" />
            </TouchableOpacity>
          </View>

          {/* Entry Type Selector */}
          <View style={styles.typeRow}>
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

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Text style={styles.label}>Amount</Text>
          <TextInput
            style={styles.input}
            placeholder="0.00"
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={setAmount}
            editable={!submitting}
          />

          {creditCheck.exceeds ? (
            <View style={styles.warningBox}>
              <Ionicons name="alert-circle" size={18} color="#C62828" />
              <Text style={styles.warningText}>
                Projected balance ({MoneyMath.format(creditCheck.projectedBalance)})
                exceeds credit limit ({MoneyMath.format(customer.credit_limit)}).
              </Text>
            </View>
          ) : null}

          {entryType === 'DEBT' ? (
            <>
              <Text style={styles.label}>Item / Cereal Type (optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Maize, Beans, Red Onion"
                value={cerealType}
                onChangeText={setCerealType}
                editable={!submitting}
              />
            </>
          ) : null}

          <Text style={styles.label}>Date (YYYY-MM-DD)</Text>
          <TextInput
            style={styles.input}
            placeholder="2026-12-21"
            value={date}
            onChangeText={setDate}
            editable={!submitting}
          />

          <Text style={styles.label}>Notes (optional)</Text>
          <TextInput
            style={[styles.input, styles.notesInput]}
            placeholder="M-Pesa ref, sack count, or agreement..."
            value={notes}
            onChangeText={setNotes}
            multiline
            editable={!submitting}
          />

          <TouchableOpacity
            style={[styles.submitBtn, submitting && styles.submitDisabled]}
            onPress={handleSubmit}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitText}>Save {entryType}</Text>
            )}
          </TouchableOpacity>
        </View>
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
    backgroundColor: '#fff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    paddingBottom: 28,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: 'bold', color: '#1A237E' },
  subtitle: { fontSize: 13, color: '#607D8B', marginTop: 2 },
  typeRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  typeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD8DC',
    alignItems: 'center',
  },
  typeText: { fontSize: 12, color: '#455A64', fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '600', color: '#37474F', marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: '#CFD8DC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#263238',
    marginBottom: 12,
    backgroundColor: '#FAFAFA',
  },
  notesInput: { minHeight: 68, textAlignVertical: 'top' },
  errorBox: {
    backgroundColor: '#FFEBEE',
    borderColor: '#EF9A9A',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  errorText: { color: '#B71C1C', fontSize: 13 },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFF3E0',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  warningText: { flex: 1, color: '#E65100', fontSize: 12, fontWeight: '600' },
  submitBtn: {
    backgroundColor: '#1A237E',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  submitDisabled: { opacity: 0.65 },
  submitText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});