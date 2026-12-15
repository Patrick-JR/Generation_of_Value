export const API_URL = '/api';

export async function requestApi(path, options = {}) {
  const response = await fetch(API_URL + path, options);
  const json = response.headers.get('content-type')?.includes('application/json');
  if (!json) throw new Error('The GOV service is unavailable. Please try again.');
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || 'The request failed. Please try again.');
    error.status = response.status;
    throw error;
  }
  return result;
}

function post(path, payload) {
  return requestApi(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export const submitOrder = payload => post('/orders', payload);
export const submitContactMessage = payload => post('/contact', payload);
export const submitMysteryNote = message => post('/mystery', { message });
export const submitFeedback = message => post('/feedback', { message });
