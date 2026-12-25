import apiClient from './client';

export const fetchAIStatus = async () => {
  const { data } = await apiClient.get('/admin/ai/status');
  return data;
};

export const generateAIQuizPreview = async (payload) => {
  const { data } = await apiClient.post('/admin/ai/generate', payload, {
    timeout: 60000, // Allow sufficient time for LLM generation
  });
  return data;
};

export const commitAIQuestions = async (quizId, questions) => {
  const { data } = await apiClient.post(`/admin/ai/quizzes/${quizId}/commit`, {
    questions,
  });
  return data;
};
