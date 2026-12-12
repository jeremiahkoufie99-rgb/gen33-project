import axios from 'axios';

const configuredBaseUrl = import.meta.env.VITE_API_URL?.trim();
const defaultBaseUrl = import.meta.env.DEV
  ? 'http://localhost:5001/api'
  : 'https://gen33-project.onrender.com/api';
const BASE_URL = (configuredBaseUrl || defaultBaseUrl).replace(/\/+$/, '');
const API_CONFIGURATION_ERROR = import.meta.env.PROD
  ? (() => {
      try {
        const apiUrl = new URL(BASE_URL);
        if (!['http:', 'https:'].includes(apiUrl.protocol)) {
          return 'VITE_API_URL must use HTTP or HTTPS.';
        }
        if (['localhost', '127.0.0.1', '[::1]'].includes(apiUrl.hostname) || apiUrl.hostname.endsWith('.localhost')) {
          return 'VITE_API_URL cannot point to localhost in production. Configure your deployed Express API URL.';
        }
        if (!apiUrl.pathname.replace(/\/+$/, '').endsWith('/api')) {
          return 'VITE_API_URL must include the /api path prefix.';
        }
        return '';
      } catch {
        return 'VITE_API_URL must be an absolute URL for your deployed Express API ending in /api.';
      }
    })()
  : '';

const http = axios.create({
  baseURL: BASE_URL,
  headers: { Accept: 'application/json' },
});

http.interceptors.request.use((config) => {
  const token = localStorage.getItem('susu_token');
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const request = async (method, endpoint, body, options = {}) => {
  if (API_CONFIGURATION_ERROR) throw new Error(API_CONFIGURATION_ERROR);

  try {
    const response = await http.request({
      method,
      url: endpoint,
      data: body,
      headers: options.headers,
    });
    return response.data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      const responseBody = error.response.data;
      const apiError = new Error(
        responseBody?.message || `The API request failed with status ${error.response.status}.`,
      );
      apiError.status = error.response.status;
      apiError.responseBody = responseBody;
      apiError.validationErrors = responseBody?.errors;
      console.error('API request returned an error response.', {
        method,
        url: `${BASE_URL}/${endpoint.replace(/^\/+/, '')}`,
        status: apiError.status,
        responseBody,
      });
      throw apiError;
    }

    if (axios.isAxiosError(error)) {
      console.error('API network request failed.', {
      method,
      url: `${BASE_URL}/${endpoint.replace(/^\/+/, '')}`,
        origin: window.location.origin,
        error: error.message,
      });
      throw new Error(`Could not reach the API at ${BASE_URL}: ${error.message}`);
    }
    throw error;
  }
};

const api = {
  get: (endpoint) => request('GET', endpoint),
  getContributions: () => request('GET', '/contributions'),
  post: (endpoint, body, options) => request('POST', endpoint, body, options),
  put: (endpoint, body) => request('PUT', endpoint, body),
  patch: (endpoint, body) => request('PATCH', endpoint, body),
  delete: (endpoint) => request('DELETE', endpoint),
};

export default api;
