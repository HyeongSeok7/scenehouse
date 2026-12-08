import type { AuthSession } from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api" + path, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new ApiError(0, "서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.");
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new ApiError(response.status, detail?.message ?? "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.", detail?.code);
  }
  return response.status === 204 ? undefined as T : await response.json() as T;
}

export function read<T>(path: string) {
  return request<T>(path);
}

export function getSession() {
  return read<AuthSession>("/auth/session");
}

export function write<T>(path: string, body: object, csrfToken: string, extra?: Record<string, string>) {
  return request<T>(path, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken, ...extra }, body: JSON.stringify(body) });
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : "예상하지 못한 문제가 생겼어요. 잠시 후 다시 시도해 주세요.";
}
