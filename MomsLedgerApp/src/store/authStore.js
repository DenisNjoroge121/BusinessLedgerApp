import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import * as SecureStore from 'expo-secure-store';

const memoryFallback = new Map();

const secureStoreStorage = {
  getItem: async (name) => {
    try {
      const value = await SecureStore.getItemAsync(name);
      return value ?? memoryFallback.get(name) ?? null;
    } catch {
      return memoryFallback.get(name) ?? null;
    }
  },
  setItem: async (name, value) => {
    memoryFallback.set(name, value);
    try {
      await SecureStore.setItemAsync(name, value);
    } catch {
      // Keep in-memory fallback if SecureStore rejects oversized values
    }
  },
  removeItem: async (name) => {
    memoryFallback.delete(name);
    try {
      await SecureStore.deleteItemAsync(name);
    } catch {
      // Ignore cleanup errors
    }
  },
};

export const useAuthStore = create(
  persist(
    (set) => ({
      user: null,
      token: null,
      refreshToken: null,
      isAuthenticated: false,
      hasHydrated: false,
      setHasHydrated: (value) => set({ hasHydrated: value }),
      setAuth: async (user, access, refresh = null) => {
        try {
          await SecureStore.setItemAsync('user_token', access);
          if (refresh) {
            await SecureStore.setItemAsync('refresh_token', refresh);
          }
        } catch {
          // Persisted store still updates below
        }
        set({
          user,
          token: access,
          refreshToken: refresh,
          isAuthenticated: true,
        });
      },
      logout: async () => {
        try {
          await SecureStore.deleteItemAsync('user_token');
          await SecureStore.deleteItemAsync('refresh_token');
        } catch {
          // Ignore cleanup errors
        }
        set({
          user: null,
          token: null,
          refreshToken: null,
          isAuthenticated: false,
        });
      },
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => secureStoreStorage),
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);