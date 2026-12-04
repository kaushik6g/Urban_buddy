import api from './client';

export const authApi = {
  register: (payload: {
    name: string;
    dateOfBirth: string;
    email: string;
    password: string;
    role: 'user' | 'admin';
    communityName?: string;
    communityCode?: string;
  }) =>
    api.post('/auth/register', payload),
  login: (payload: { email: string; password: string }) => api.post('/auth/login', payload),
};

export const userApi = {
  profile: () => api.get('/users/profile', { params: { view: 'account' } }),
  leaderboard: (topOnly = false) => api.get('/users/leaderboard', { params: topOnly ? { view: 'top' } : undefined }),
  joinCommunity: (code: string, confirmChange: boolean) => api.post('/users/join-community', { code, confirmChange }),
};

export const complaintApi = {
  deleted: () => api.get('/complaints/deleted'),
  remove: (id: string) => api.delete('/complaints/' + encodeURIComponent(id)),
  create: (formData: FormData) =>
    api.post('/complaints', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    }),
  list: (params: { page?: number; limit?: number; category?: string; status?: string }) =>
    api.get('/complaints', { params }),
  dashboard: () => api.get('/complaints/my', { params: { view: 'dashboard' } }),
  my: () => api.get('/complaints/my'),
};

export const adminApi = {
  dashboard: () => api.get('/admin/dashboard'),
  listComplaints: (page: number, status: string, signal: AbortSignal) =>
    api.get('/admin/complaints', { params: { page, status: status || undefined }, signal }),
  getCommunity: () => api.get('/admin/community'),
  approveComplaint: (id: string, reviewVersion: number) => api.put(`/admin/complaints/${id}/approve`, { reviewVersion }),
  rejectComplaint: (id: string, note: string, reviewVersion: number) => api.put(`/admin/complaints/${id}/reject`, { note, reviewVersion }),
  updateStatus: (id: string, status: string, progressNote: string, reviewVersion: number) =>
    api.put(`/admin/complaints/${id}/status`, { status, progressNote, reviewVersion }),
};
