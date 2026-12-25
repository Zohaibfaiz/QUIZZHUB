import apiClient from './client';

export const fetchAdminWarnings = async ({ q = '', severity = 'all', source = 'all' } = {}) => {
  const params = {};
  if (q.trim()) params.q = q.trim();
  if (severity && severity !== 'all') params.severity = severity;
  if (source && source !== 'all') params.source = source;
  const { data } = await apiClient.get('/admin/warnings', { params });
  return data;
};

export const issueAdminWarning = async (payload) => {
  const { data } = await apiClient.post('/admin/warnings', payload);
  return data;
};
