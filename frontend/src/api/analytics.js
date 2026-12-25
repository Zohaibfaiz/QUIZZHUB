import apiClient from './client';

export const fetchAdminAnalytics = async (quizId = '') => {
  const params = {};
  if (quizId) params.quiz_id = quizId;
  const { data } = await apiClient.get('/admin/analytics', { params });
  return data;
};
