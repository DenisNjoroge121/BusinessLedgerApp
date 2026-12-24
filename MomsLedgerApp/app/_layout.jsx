import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useAuthStore } from '../src/store/authStore';

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const lastRedirectRef = useRef(null);

  useEffect(() => {
    if (!hasHydrated) return;
    setOnUnauthorized(() => useAuthStore.getState().logout());

    const inAuthGroup = segments[0] === '(auth)';
    const target = !isAuthenticated && !inAuthGroup
      ? '/(auth)/login'
      : isAuthenticated && inAuthGroup
        ? '/(tabs)'
        : null;

    if (target && lastRedirectRef.current !== target) {
      lastRedirectRef.current = target;
      router.replace(target);
    } else if (!target) {
      lastRedirectRef.current = null;
    }
  }, [hasHydrated, isAuthenticated, segments, router]);

  if (!hasHydrated) {
    return (
      <View style={styles.splash}>
        <ActivityIndicator size="large" color="#1A237E" />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="customers" />
        <Stack.Screen name="category/[id]" />
        <Stack.Screen name="customer/[id]" />
      </Stack>
    </>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8F9FA',
  },
});