import apiClient from './client';

export const fetchLiveMonitor = async ({ quizId = '', status = 'all', eventType = 'all' } = {}) => {
  const params = {};
  if (quizId) params.quiz_id = quizId;
  if (status && status !== 'all') params.status = status;
  if (eventType && eventType !== 'all') params.event_type = eventType;
  const { data } = await apiClient.get('/admin/monitoring/live', { params });
  return data;
};

export const fetchAttemptInspector = async (attemptId) => {
  const { data } = await apiClient.get(`/admin/monitoring/attempts/${attemptId}`);
  return data;
};

export const disqualifyAttempt = async (attemptId, reason) => {
  const { data } = await apiClient.post(`/admin/monitoring/attempts/${attemptId}/disqualify`, {
    reason,
  });
  return data;
};
