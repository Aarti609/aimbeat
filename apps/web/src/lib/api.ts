import { demoApi } from './demo-api';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
export const isDemoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

async function request(url: string, options: RequestInit) {
  try {
    return await fetch(url, options);
  } catch (reason) {
    if (reason instanceof TypeError) {
      throw new Error(
        `Cannot reach the Aimbeat API at ${API_URL}. Start the API with PostgreSQL, Redis, and Kafka available, then retry. If the API is running, check its WEB_ORIGIN setting.`,
      );
    }
    throw reason;
  }
}

export async function api(path: string, options: RequestInit = {}) {
  if (isDemoMode) return demoApi(path, options);

  const token =
    typeof window !== 'undefined'
      ? localStorage.getItem('accessToken')
      : null;
  const send = (accessToken: string | null) =>
    request(`${API_URL}/api${path}`, {
      ...options,
      credentials: 'include',
      headers: {
        'content-type': 'application/json',
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
        ...options.headers,
      },
    });

  let response = await send(token);
  if (
    response.status === 401 &&
    typeof window !== 'undefined' &&
    path !== '/auth/refresh' &&
    path !== '/auth/login'
  ) {
    const refreshed = await request(`${API_URL}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (refreshed.ok) {
      const session = await refreshed.json();
      localStorage.setItem('accessToken', session.accessToken);
      response = await send(session.accessToken);
    } else {
      localStorage.removeItem('accessToken');
    }
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || 'Request failed');
  return body;
}
