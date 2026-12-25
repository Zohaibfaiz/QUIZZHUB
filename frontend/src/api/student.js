import apiClient from './client';

export const fetchStudentDashboard = async () => {
  const { data } = await apiClient.get('/student/dashboard');
  return data;
};

export const startQuizAttempt = async (quizId) => {
  const { data } = await apiClient.post(`/student/quizzes/${quizId}/start`);
  return data;
};

export const fetchAttemptSession = async (attemptId) => {
  const { data } = await apiClient.get(`/student/attempts/${attemptId}`);
  return data;
};
