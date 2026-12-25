import axios from 'axios';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.PROD ? '/api/v1' : 'http://127.0.0.1:8000/api/v1');

export const ACCESS_TOKEN_KEY = 'quizzhub_access_token';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 45000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = error.config?.url || '';
    const isLoginAttempt = requestUrl.includes('/auth/login');

    if (error.response?.status === 401 && !isLoginAttempt) {
      localStorage.removeItem(ACCESS_TOKEN_KEY);
      window.dispatchEvent(
        new CustomEvent('quizzhub:session-expired', {
          detail: error.response?.data?.detail || 'Your session has expired. Please sign in again.',
        })
      );
    }
    return Promise.reject(error);
  }
);

export const fetchSystemHealth = async () => {
  const { data } = await apiClient.get('/health');
  return data;
};

export default apiClient;
