const BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5001').replace(/\/+$/, '');

const request = async (method, endpoint, body, options = {}) => {
  const headers = {};
  const token = localStorage.getItem('susu_token');

  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  Object.assign(headers, options.headers || {});

  let response;
  try {
    response = await fetch(`${BASE_URL}/${endpoint.replace(/^\/+/, '')}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (error) {
    console.error('API network request failed.', {
      method,
      url: `${BASE_URL}/${endpoint.replace(/^\/+/, '')}`,
      origin: window.location.origin,
      error: error.message,
    });
    throw new Error(`Could not reach the API at ${BASE_URL}: ${error.message}`);
  }

  const responseText = await response.text();
  let data = {};
  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch {
      data = { message: responseText };
    }
  }

  if (!response.ok) {
    const error = new Error(data.message || `The API request failed with status ${response.status}.`);
    error.status = response.status;
    error.responseBody = data;
    error.validationErrors = data.errors;
    console.error('API request returned an error response.', {
      method,
      url: `${BASE_URL}/${endpoint.replace(/^\/+/, '')}`,
      status: response.status,
      responseBody: data,
    });
    throw error;
  }

  return data;
};

const api = {
  get: (endpoint) => request('GET', endpoint),
  post: (endpoint, body, options) => request('POST', endpoint, body, options),
  put: (endpoint, body) => request('PUT', endpoint, body),
  patch: (endpoint, body) => request('PATCH', endpoint, body),
  delete: (endpoint) => request('DELETE', endpoint),
};

export default api;
