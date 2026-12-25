import apiClient from './client';

export const fetchNotifications = async ({ unreadOnly = false, limit = 30 } = {}) => {
  const { data } = await apiClient.get('/notifications', {
    params: { unread_only: unreadOnly, limit },
  });
  return data;
};

export const markNotificationRead = async (notificationId) => {
  const { data } = await apiClient.patch(`/notifications/${notificationId}/read`);
  return data;
};

export const markAllNotificationsRead = async () => {
  const { data } = await apiClient.patch('/notifications/read-all');
  return data;
};

export const dismissNotification = async (notificationId) => {
  const { data } = await apiClient.delete(`/notifications/${notificationId}`);
  return data;
};
