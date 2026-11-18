const BASE = 'http://127.0.0.1:3000';

class Api {
  static async request(path, method = 'GET', body) {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `request failed (${res.status})`);
    return data;
  }

  static listJobs() {
    return Api.request('/jobs');
  }

  static stats() {
    return Api.request('/jobs/stats');
  }

  static getJob(id) {
    return Api.request(`/jobs/${id}`);
  }

  static createJob(body) {
    return Api.request('/jobs', 'POST', body);
  }

  static pause(id) {
    return Api.request(`/jobs/${id}/pause`, 'POST');
  }

  static resume(id) {
    return Api.request(`/jobs/${id}/resume`, 'POST');
  }

  static approve(id) {
    return Api.request(`/jobs/${id}/approve`, 'POST');
  }

  static reject(id) {
    return Api.request(`/jobs/${id}/reject`, 'POST');
  }
}

export default Api;
