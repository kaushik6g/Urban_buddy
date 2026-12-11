import { shouldExpireSession } from '../utils/session';
import axios from 'axios';
import { storage } from '../utils/storage';

const api = axios.create({
  baseURL: import.meta.env.DEV ? import.meta.env.VITE_API_URL || 'http://localhost:5000/api' : '/backend-api',
});

api.interceptors.request.use((config) => {
  const token = storage.getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(response => response, error => {
  const config = error.config;
  const status = error.response?.status;
  const token = storage.getToken();
  if (shouldExpireSession(status, config?.url, config?.headers?.Authorization, token)) {
    storage.clearAll();
    window.dispatchEvent(new Event('urbanbuddy:session-expired'));
  }
  return Promise.reject(error);
});

export default api;
