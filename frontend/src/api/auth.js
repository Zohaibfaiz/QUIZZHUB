import apiClient from './client';

export const loginRequest = async ({ email, password, expectedRole }) => {
  const { data } = await apiClient.post('/auth/login', {
    email,
    password,
    expected_role: expectedRole || null,
  });
  return data;
};

export const studentSignupRequest = async ({
  fullName,
  email,
  registrationNumber,
  department,
  password,
}) => {
  const { data } = await apiClient.post('/auth/student/signup', {
    full_name: fullName,
    email,
    registration_number: registrationNumber,
    department: department || null,
    password,
  });
  return data;
};

export const fetchCurrentUser = async () => {
  const { data } = await apiClient.get('/auth/me');
  return data;
};

export const logoutRequest = async () => {
  const { data } = await apiClient.post('/auth/logout');
  return data;
};
