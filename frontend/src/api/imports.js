import apiClient from './client';

export const downloadImportTemplate = async (format = 'xlsx') => {
  const response = await apiClient.get('/admin/imports/template', {
    params: { format },
    responseType: 'blob',
  });
  const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.setAttribute('download', `quizzhub_questions_template.${format}`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
};

export const previewImportFile = async (file) => {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await apiClient.post('/admin/imports/preview', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
};

export const commitImportedQuestions = async (quizId, questions) => {
  const { data } = await apiClient.post(`/admin/imports/quizzes/${quizId}/commit`, {
    questions,
  });
  return data;
};
