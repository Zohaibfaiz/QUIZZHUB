import apiClient from './client';

export const fetchStudentDashboard = async () => {
  const { data } = await apiClient.get('/student/dashboard');
  return data;
};

export const fetchStudentQuizEntry = async (quizId) => {
  const { data } = await apiClient.get(`/student/quizzes/${quizId}`);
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

export const autoSaveAnswer = async (attemptId, { questionId, selectedOptionIds, currentQuestionIndex }) => {
  const { data } = await apiClient.put(`/student/attempts/${attemptId}/answers`, {
    question_id: questionId,
    selected_option_ids: selectedOptionIds,
    current_question_index: currentQuestionIndex,
  });
  return data;
};

export const persistQuestionPosition = async (attemptId, currentQuestionIndex) => {
  const { data } = await apiClient.patch(`/student/attempts/${attemptId}/position`, {
    current_question_index: currentQuestionIndex,
  });
  return data;
};

export const syncAttemptTimer = async (attemptId) => {
  const { data } = await apiClient.get(`/student/attempts/${attemptId}/timer`);
  return data;
};

export const submitQuizAttempt = async (attemptId) => {
  const { data } = await apiClient.post(`/student/attempts/${attemptId}/submit`);
  return data;
};

export const reportSecurityEvent = async (attemptId, { eventType, details, meta = null }) => {
  const { data } = await apiClient.post(`/student/attempts/${attemptId}/security-events`, {
    event_type: eventType,
    details,
    meta,
  });
  return data;
};

export const fetchAttemptReapproval = async (attemptId) => {
  const { data } = await apiClient.get(`/student/attempts/${attemptId}/reapproval`);
  return data;
};

export const requestAttemptReapproval = async (attemptId, studentExplanation = '') => {
  const { data } = await apiClient.post(`/student/attempts/${attemptId}/reapproval-request`, {
    student_explanation: studentExplanation.trim() || null,
  });
  return data;
};

export const resumeApprovedAttempt = async (attemptId) => {
  const { data } = await apiClient.post(`/student/attempts/${attemptId}/resume`);
  return data;
};

export const fetchMyReapprovals = async () => {
  const { data } = await apiClient.get('/student/reapprovals');
  return data;
};

export const acknowledgeWarning = async (warningId) => {
  const { data } = await apiClient.patch(`/student/warnings/${warningId}/acknowledge`);
  return data;
};

export const fetchStudentReleasedScorecard = async (attemptId) => {
  const { data } = await apiClient.get(`/student/results/${attemptId}`);
  return data;
};
