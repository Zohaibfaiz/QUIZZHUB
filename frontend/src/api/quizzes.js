import apiClient from './client';

export const fetchQuizzes = async ({ q = '', status = 'all', subject = '', page = 1, pageSize = 24 } = {}) => {
  const params = { page, page_size: pageSize };
  if (q.trim()) params.q = q.trim();
  if (status && status !== 'all') params.status = status;
  if (subject.trim()) params.subject = subject.trim();
  const { data } = await apiClient.get('/admin/quizzes', { params });
  return data;
};

export const fetchQuizDetail = async (quizId) => {
  const { data } = await apiClient.get(`/admin/quizzes/${quizId}`);
  return data;
};

export const createQuiz = async (payload) => {
  const { data } = await apiClient.post('/admin/quizzes', payload);
  return data;
};

export const updateQuiz = async (quizId, payload) => {
  const { data } = await apiClient.put(`/admin/quizzes/${quizId}`, payload);
  return data;
};

export const deleteQuiz = async (quizId) => {
  const { data } = await apiClient.delete(`/admin/quizzes/${quizId}`);
  return data;
};

export const addQuizQuestion = async (quizId, payload) => {
  const { data } = await apiClient.post(`/admin/quizzes/${quizId}/questions`, payload);
  return data;
};

export const updateQuizQuestion = async (quizId, questionId, payload) => {
  const { data } = await apiClient.put(`/admin/quizzes/${quizId}/questions/${questionId}`, payload);
  return data;
};

export const deleteQuizQuestion = async (quizId, questionId) => {
  const { data } = await apiClient.delete(`/admin/quizzes/${quizId}/questions/${questionId}`);
  return data;
};

export const reorderQuizQuestions = async (quizId, questionIds) => {
  const { data } = await apiClient.patch(`/admin/quizzes/${quizId}/questions/reorder`, {
    question_ids: questionIds,
  });
  return data;
};

export const fetchQuizAssignments = async (quizId) => {
  const { data } = await apiClient.get(`/admin/quizzes/${quizId}/assignments`);
  return data;
};

export const saveQuizAssignments = async (quizId, { assignToAll, studentIds }) => {
  const { data } = await apiClient.put(`/admin/quizzes/${quizId}/assignments`, {
    assign_to_all: assignToAll,
    student_ids: studentIds,
  });
  return data;
};

export const publishQuiz = async (quizId, { startTime = null, endTime = null } = {}) => {
  const { data } = await apiClient.post(`/admin/quizzes/${quizId}/publish`, {
    start_time: startTime,
    end_time: endTime,
  });
  return data;
};

export const changeQuizStatus = async (quizId, status) => {
  const { data } = await apiClient.patch(`/admin/quizzes/${quizId}/status`, { status });
  return data;
};
