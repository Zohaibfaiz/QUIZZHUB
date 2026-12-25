import apiClient from './client';

export const fetchAdminReapprovals = async (status = 'all') => {
  const params = status && status !== 'all' ? { status } : {};
  const { data } = await apiClient.get('/admin/reapprovals', { params });
  return data;
};

export const fetchAdminReapprovalDetail = async (requestId) => {
  const { data } = await apiClient.get(`/admin/reapprovals/${requestId}`);
  return data;
};

export const approveReapprovalRequest = async (requestId, payload) => {
  const { data } = await apiClient.post(`/admin/reapprovals/${requestId}/approve`, payload);
  return data;
};

export const rejectReapprovalRequest = async (requestId, payload) => {
  const { data } = await apiClient.post(`/admin/reapprovals/${requestId}/reject`, payload);
  return data;
};
