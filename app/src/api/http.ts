import type { GymApi, UploadFile } from './types';
import { ApiError } from './types';
import { t } from '../strings';

const TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

/** REST client for the NestJS API. All routes under /v1, bearer token, `{ message }` errors. */
export function createHttpApi(baseUrl: string, onUnauthorized: () => void): GymApi {
  const root = `${baseUrl.replace(/\/$/, '')}/v1`;
  let token: string | null = null;

  async function request<T>(method: string, path: string, body?: unknown, timeoutMs = TIMEOUT_MS): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(`${root}/${path}`, { method, headers, body: payload, signal: controller.signal });
    } catch {
      throw new ApiError(t.common.networkError, 0, true);
    } finally {
      clearTimeout(timer);
    }

    return handle<T>(path, res.status, res.status === 204 ? '' : await res.text());
  }

  function handle<T>(path: string, status: number, text: string): T {
    if (status === 204) return null as T;
    let data: { message?: string } | null = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // A proxy error page (HTML) instead of the API's JSON.
    }
    if (status < 200 || status >= 300) {
      // Login failures are also 401 but must show their own message.
      if (status === 401 && path !== 'auth/login') onUnauthorized();
      throw new ApiError(data?.message ?? `Request failed (${status})`, status);
    }
    return data as T;
  }

  /**
   * Multipart upload of a local file. Uses XMLHttpRequest, not fetch: Expo replaces the global
   * fetch with expo/fetch, which rejects React Native's { uri, name, type } file parts
   * ("Unsupported FormDataPart implementation") before sending anything. React Native's XHR
   * reads the file from its uri natively. Longer timeout, since a screenshot on mobile data is slow.
   *
   * Where there is no XMLHttpRequest (Node, e.g. the contract tests, which pass a real Blob),
   * falls back to fetch with the same headers, timeout and response handling.
   */
  function upload<T>(path: string, form: FormData): Promise<T> {
    if (typeof XMLHttpRequest === 'undefined') return request<T>('POST', path, form, UPLOAD_TIMEOUT_MS);
    return new Promise<T>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${root}/${path}`);
      xhr.setRequestHeader('Accept', 'application/json');
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.timeout = UPLOAD_TIMEOUT_MS;
      xhr.onload = () => {
        try {
          resolve(handle<T>(path, xhr.status, xhr.responseText));
        } catch (e) {
          reject(e);
        }
      };
      xhr.onerror = () => reject(new ApiError(t.common.networkError, 0, true));
      xhr.ontimeout = () => reject(new ApiError(t.common.networkError, 0, true));
      xhr.send(form);
    });
  }

  const get = <T>(p: string) => request<T>('GET', p);
  const post = <T>(p: string, b?: unknown) => request<T>('POST', p, b ?? {});
  const patch = <T>(p: string, b: unknown) => request<T>('PATCH', p, b);
  const enc = encodeURIComponent;

  return {
    setToken: (value) => {
      token = value;
    },
    login: (body) => post('auth/login', body),
    me: () => get('auth/me'),
    changePassword: (body) => post('auth/change-password', body),
    getGym: (id) => get(`gyms/${enc(id)}`),

    getMembership: () => get('me/membership'),
    getProgress: () => get('me/progress'),
    getCheckinKey: () => get('me/checkin-key'),
    getHistory: (id) => get(`me/history/${enc(id)}`),
    getTodayPlan: () => get('me/plan/today'),
    saveSessions: (sessions) => post('me/sessions', { sessions }),
    uploadPaymentProof: (file: UploadFile) => {
      const form = new FormData();
      // React Native's FormData accepts { uri, name, type } file descriptors.
      form.append('file', file as unknown as Blob);
      return upload('me/payment-proofs', form);
    },
    requestFreeze: (body) => post('me/freeze', body),

    getAnnouncements: () => get('announcements'),
    getExercises: () => get('exercises'),

    scan: (code) => post('checkins/scan', { code }),
    recordPayment: (body) => post('payments', body),

    trainerToday: () => get('trainer/today'),
    setSessionDone: (id, done) => patch(`trainer/sessions/${enc(id)}`, { done }),
    trainerClients: () => get('trainer/clients'),
    clientBests: (memberId) => get(`trainer/clients/${enc(memberId)}/bests`),
    createPlan: (body) => post('trainer/plans', body),
  };
}
