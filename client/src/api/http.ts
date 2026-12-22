import type { ApiErrorBody, ValidationIssue } from '../types/api';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ValidationIssue[];
  readonly requestId: string | undefined;

  constructor(
    status: number,
    code: string,
    message: string,
    details: ValidationIssue[] = [],
    requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

// Access-токен хранится только в памяти SPA (не в localStorage/sessionStorage).
let accessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;
let authExpiredHandler: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAuthExpiredHandler(handler: (() => void) | null): void {
  authExpiredHandler = handler;
}

function notifyAuthExpired(): void {
  authExpiredHandler?.();
}

const API_BASE = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/+$/, '');

function buildUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (/^https?:\/\//i.test(API_BASE)) {
    return `${API_BASE}${normalizedPath}`;
  }
  return `${window.location.origin}${API_BASE}${normalizedPath}`;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  skipAuthRefresh?: boolean;
  signal?: AbortSignal;
}

async function parseResponse(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined;
  }
  const text = await response.text();
  if (!text) {
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function toApiError(status: number, payload: unknown): ApiError {
  if (typeof payload === 'object' && payload !== null && 'error' in payload) {
    const error = (payload as ApiErrorBody).error;
    if (typeof error === 'object' && error !== null) {
      return new ApiError(
        status,
        typeof error.code === 'string' ? error.code : 'UNKNOWN_ERROR',
        typeof error.message === 'string' ? error.message : 'Произошла ошибка',
        Array.isArray(error.details) ? error.details : [],
        typeof error.requestId === 'string' ? error.requestId : undefined,
      );
    }
  }

  const fallbackMessage =
    status === 429
      ? 'Слишком много запросов. Попробуйте позже.'
      : 'Произошла ошибка при обращении к серверу';
  return new ApiError(status, status >= 500 ? 'SERVER_ERROR' : 'UNKNOWN_ERROR', fallbackMessage);
}

async function rawRequest(
  path: string,
  options: RequestOptions,
  withAuth: boolean,
): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (withAuth && accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  try {
    return await fetch(buildUrl(path), {
      method: options.method ?? 'GET',
      headers,
      credentials: 'include',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Не удалось соединиться с сервером. Проверьте подключение к сети.',
    );
  }
}

/**
 * Обновляет access-токен по httpOnly refresh-cookie.
 * Параллельные вызовы (single-flight) ждут один и тот же запрос /auth/refresh.
 */
export function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const response = await rawRequest('/auth/refresh', { method: 'POST' }, false);
      const payload = await parseResponse(response);
      if (!response.ok) {
        setAccessToken(null);
        return null;
      }
      const data = (payload as { data?: { accessToken?: unknown } } | undefined)?.data;
      const token = typeof data?.accessToken === 'string' ? data.accessToken : null;
      setAccessToken(token);
      return token;
    } catch {
      setAccessToken(null);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await rawRequest(path, options, true);
  let payload = await parseResponse(response);

  if (response.status === 401 && !options.skipAuthRefresh) {
    const newToken = await refreshAccessToken();

    if (!newToken) {
      setAccessToken(null);
      notifyAuthExpired();
      throw toApiError(response.status, payload);
    }

    response = await rawRequest(path, options, true);
    payload = await parseResponse(response);
  }

  if (!response.ok) {
    throw toApiError(response.status, payload);
  }

  return payload as T;
}

type QueryValue = string | number | boolean | undefined | null;

export function toQueryString(params: Record<string, QueryValue>): string {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    searchParams.set(key, String(value));
  }

  const query = searchParams.toString();
  return query ? `?${query}` : '';
}
