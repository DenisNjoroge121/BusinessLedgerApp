import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import { useAuthStore } from '../store/authStore';

const BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'http://192.168.100.6:8000/api'
).replace(/\/+$/, '');

const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: 10000,
});

// Request Interceptor: Attach JWT Bearer Token
apiClient.interceptors.request.use(
  async (config) => {
    const token = await SecureStore.getItemAsync('user_token');
    if (token) {
      config.headers = config.headers ?? {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Log failed URL/status and clear auth on 401
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    console.log('API Error:', {
      baseURL: error.config?.baseURL,
      url: error.config?.url,
      status: error.response?.status ?? null,
      code: error.code ?? null,
      message: error.message,
    });

    if (error.response?.status === 401) {
      await useAuthStore.getState().logout();
    }

    return Promise.reject(error);
  }
);

export default apiClient;