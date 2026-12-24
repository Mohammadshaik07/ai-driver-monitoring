const API_BASE = import.meta.env.VITE_API_URL || "";

export function getStoredToken() {
  return localStorage.getItem("dms_token") || "";
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem("dms_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(token, user) {
  localStorage.setItem("dms_token", token);
  localStorage.setItem("dms_user", JSON.stringify(user));
}

export function clearAuthSession() {
  localStorage.removeItem("dms_token");
  localStorage.removeItem("dms_user");
}

async function request(path, options = {}, _attempt = 0) {
  const token = getStoredToken();
  const method = (options.method || "GET").toUpperCase();
  const isSafeGet = method === "GET";
  const maxRetries = isSafeGet ? 3 : 0;

  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers
    });
  } catch (networkErr) {
    if (_attempt < maxRetries) {
      await new Promise((r) => setTimeout(r, 600 * (_attempt + 1)));
      return request(path, options, _attempt + 1);
    }
    const err = new Error(
      "Unable to reach the backend server on port 8000. Run start.bat and try again."
    );
    err.status = 0;
    throw err;
  }

  if (response.status === 204) {
    return null;
  }

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }

  // Retry transient proxy/startup 5xx errors on safe GET requests (e.g., while FastAPI boots)
  const isTransient5xx =
    response.status >= 500 &&
    response.status <= 504 &&
    (!data || !data.detail || !String(data.detail).trim());
  if (isSafeGet && isTransient5xx && _attempt < maxRetries) {
    await new Promise((r) => setTimeout(r, 600 * (_attempt + 1)));
    return request(path, options, _attempt + 1);
  }

  if (!response.ok) {
    if (
      response.status === 401 &&
      !path.startsWith("/api/auth/login") &&
      !path.startsWith("/api/auth/register") &&
      !path.startsWith("/api/auth/forgot-password") &&
      !path.startsWith("/api/auth/reset-password")
    ) {
      clearAuthSession();
      window.dispatchEvent(new Event("dms:auth-expired"));
    }
    const fallbackMsg =
      response.status === 500 && (!data || !data.detail)
        ? "Backend is starting up or unavailable (HTTP 500). Please wait a moment and refresh."
        : `Request failed (${response.status})`;
    const message =
      (data && (data.detail || data.message)) || fallbackMsg;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const api = {
  health: () => request("/health"),

  // Auth
  login: (email, password) =>
    request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    }),
  register: (payload) =>
    request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  verify2FA: (challenge_token, code) =>
    request("/api/auth/verify-2fa", {
      method: "POST",
      body: JSON.stringify({ challenge_token, code })
    }),
  resend2FA: (challenge_token) =>
    request("/api/auth/resend-2fa", {
      method: "POST",
      body: JSON.stringify({ challenge_token })
    }),
  forgotPassword: (email) =>
    request("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email })
    }),
  resetPassword: (challenge_token, code, new_password) =>
    request("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ challenge_token, code, new_password })
    }),
  requestEnable2FA: () =>
    request("/api/auth/2fa/request-enable", { method: "POST" }),
  confirmEnable2FA: (code) =>
    request("/api/auth/2fa/confirm-enable", {
      method: "POST",
      body: JSON.stringify({ code })
    }),
  disable2FA: (password) =>
    request("/api/auth/2fa/disable", {
      method: "POST",
      body: JSON.stringify({ password })
    }),
  me: () => request("/api/auth/me"),

  // Drivers & Contacts
  getProfile: () => request("/api/drivers/me"),
  updateProfile: (payload) =>
    request("/api/drivers/me", {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  uploadProfilePhoto: async (file) => {
    const token = getStoredToken();
    const formData = new FormData();
    formData.append("file", file);
    const response = await fetch(`${API_BASE}/api/drivers/me/photo`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { detail: text };
    }
    if (!response.ok) {
      if (response.status === 401) {
        clearAuthSession();
        window.dispatchEvent(new Event("dms:auth-expired"));
      }
      throw new Error((data && data.detail) || `Upload failed (${response.status})`);
    }
    return data;
  },
  deleteProfilePhoto: () =>
    request("/api/drivers/me/photo", { method: "DELETE" }),
  resolveAssetUrl: (path) => {
    if (!path) return "";
    if (/^https?:\/\//i.test(path) || path.startsWith("data:")) return path;
    return `${API_BASE}${path}`;
  },
  addContact: (payload) =>
    request("/api/drivers/me/contacts", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  deleteContact: (id) =>
    request(`/api/drivers/me/contacts/${id}`, { method: "DELETE" }),
  getEscalationStatus: () => request("/api/drivers/me/escalation-status"),
  testEscalation: () =>
    request("/api/drivers/me/test-escalation", { method: "POST" }),
  listDrivers: () => request("/api/drivers/"),

  // Live Monitoring
  monitorStatus: () => request("/api/monitor/status"),
  startSession: () =>
    request("/api/monitor/sessions/start", { method: "POST" }),
  stopSession: (sessionId) =>
    request(`/api/monitor/sessions/${sessionId}/stop`, { method: "POST" }),
  analyzeFrame: (payload) =>
    request("/api/monitor/analyze-frame", {
      method: "POST",
      body: JSON.stringify(payload)
    }),

  // Incidents & Analytics
  listIncidents: (params = {}) => {
    const q = new URLSearchParams();
    if (params.category) q.set("category", params.category);
    if (params.severity) q.set("severity", params.severity);
    if (params.limit) q.set("limit", String(params.limit));
    const qs = q.toString();
    return request(`/api/incidents/${qs ? `?${qs}` : ""}`);
  },
  acknowledgeIncident: (id) =>
    request(`/api/incidents/${id}/acknowledge`, { method: "PATCH" }),
  resetData: (scope = "mine") =>
    request(`/api/incidents/reset?scope=${encodeURIComponent(scope)}`, {
      method: "DELETE"
    }),
  analyticsSummary: () => request("/api/incidents/analytics/summary"),
  listModelMetrics: () => request("/api/incidents/metrics/models"),
  recordModelMetric: (payload) =>
    request("/api/incidents/metrics/models", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  downloadIncidentsCsv: async () => {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/api/incidents/export/csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
    if (!res.ok) {
      if (res.status === 401) {
        clearAuthSession();
        window.dispatchEvent(new Event("dms:auth-expired"));
      }
      throw new Error("CSV export failed.");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "dms_incidents.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
};
