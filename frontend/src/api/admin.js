import apiClient from './client';

export const fetchAdminDashboard = async () => {
  const { data } = await apiClient.get('/admin/dashboard');
  return data;
};

export const fetchStudents = async ({ q = '', status = 'all', department = '', page = 1, pageSize = 20 } = {}) => {
  const params = { page, page_size: pageSize };
  if (q.trim()) params.q = q.trim();
  if (status && status !== 'all') params.status = status;
  if (department.trim()) params.department = department.trim();
  const { data } = await apiClient.get('/admin/students', { params });
  return data;
};

export const fetchStudentDetail = async (studentId) => {
  const { data } = await apiClient.get(`/admin/students/${studentId}`);
  return data;
};

export const createStudent = async (payload) => {
  const { data } = await apiClient.post('/admin/students', payload);
  return data;
};

export const updateStudent = async (studentId, payload) => {
  const { data } = await apiClient.put(`/admin/students/${studentId}`, payload);
  return data;
};

export const updateStudentStatus = async (studentId, isActive) => {
  const { data } = await apiClient.patch(`/admin/students/${studentId}/status`, {
    is_active: isActive,
  });
  return data;
};

export const deleteStudent = async (studentId) => {
  const { data } = await apiClient.delete(`/admin/students/${studentId}`);
  return data;
};
