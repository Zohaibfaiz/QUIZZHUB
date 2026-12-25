import apiClient from './client';

export const fetchAdminResults = async ({ quizId = '', outcome = 'all', q = '' } = {}) => {
  const params = {};
  if (quizId) params.quiz_id = quizId;
  if (outcome && outcome !== 'all') params.outcome = outcome;
  if (q.trim()) params.q = q.trim();
  const { data } = await apiClient.get('/admin/results', { params });
  return data;
};

export const fetchAdminScorecard = async (attemptId) => {
  const { data } = await apiClient.get(`/admin/results/${attemptId}`);
  return data;
};

export const toggleQuizResultVisibility = async (quizId, resultVisible) => {
  const { data } = await apiClient.patch(`/admin/results/quizzes/${quizId}/visibility`, {
    result_visible: resultVisible,
  });
  return data;
};

export const exportResultsFile = async ({ format = 'xlsx', quizId = '', outcome = 'all', q = '' } = {}) => {
  const params = { format };
  if (quizId) params.quiz_id = quizId;
  if (outcome && outcome !== 'all') params.outcome = outcome;
  if (q.trim()) params.q = q.trim();

  const response = await apiClient.get('/admin/results/export', {
    params,
    responseType: 'blob',
  });
  const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.setAttribute('download', `quizzhub_results_report.${format}`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
};
