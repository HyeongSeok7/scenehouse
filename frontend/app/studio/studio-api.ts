import { ApiError } from '../../lib/api-browser';
import type { AuthSession, Booking, Genre, Show, ShowSession } from '../../lib/types';

export type Access = AuthSession;
export type SessionStatus = ShowSession['status'];
export type BookingStatus = Booking['status'];
export type { Booking, Show, ShowSession };

export const genres = ['연극', '무용', '음악', '퍼포먼스'] as const satisfies readonly Genre[];
export const artworkOptions = [
  ['/art/last-signal.webp', '마지막 신호'],
  ['/art/blue-hour.webp', '블루 아워'],
  ['/art/moon-letters.webp', '달에게 쓰는 편지'],
  ['/art/late-jazz.webp', '늦은 밤의 재즈'],
  ['/art/quiet-room.webp', '고요한 방'],
  ['/art/silver-night.webp', '은빛의 밤'],
] as const;

export type ShowDraft = Omit<Show, 'id' | 'sessions'>;
export type StudioBooking = Booking & { patronName: string; patronEmail: string };
export type Overview = {
  showCount: number;
  sessionCount: number;
  confirmedCount: number;
  checkedInCount: number;
  cancelledCount: number;
  waitingCount: number;
};
export type Audit = { id: number; action: string; detail: string; actor: string; createdAt: string };
export const accessChangedEvent = 'scenehouse:studio-access-changed';

export async function studioRequest<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  const timeout = AbortSignal.timeout(12000);
  const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  try {
    response = await fetch(`/api${path}`, { ...options, credentials: 'same-origin', cache: 'no-store', signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, '서비스에 연결할 수 없습니다. 연결 상태를 확인하고 다시 시도해 주세요.');
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: string; code?: string } | null;
    const operatorRefused = path.startsWith('/operator/') && (response.status === 401 || body?.code === 'FORBIDDEN');
    if (operatorRefused || body?.code === 'CSRF_INVALID' || body?.code === 'DEMO_DISABLED') {
      window.dispatchEvent(new Event(accessChangedEvent));
    }
    throw new ApiError(response.status, body?.message ?? '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.', body?.code);
  }
  if (response.status === 204) return undefined as T;
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new ApiError(response.status, '응답을 확인할 수 없습니다. 페이지를 새로 고쳐 주세요.');
  }
  try { return await response.json() as T; }
  catch { throw new ApiError(response.status, '응답을 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.'); }
}

export function studioWrite<T>(path: string, method: 'POST' | 'PATCH', csrfToken: string, body: object) {
  return studioRequest<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    body: JSON.stringify(body),
  });
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

const seoul = 'Asia/Seoul';
const calendarFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: seoul, month: 'long', day: 'numeric', weekday: 'short' });
const clockFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: seoul, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dateTileFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: seoul, month: 'numeric', day: 'numeric' });
export const wonFormat = new Intl.NumberFormat('ko-KR');

export function calendarDay(value: string | Date) {
  return calendarFormat.format(new Date(value));
}

export function showTime(value: string) {
  return `${calendarDay(value)} ${clockFormat.format(new Date(value))}`;
}

export function dateTile(value: string) {
  const parts = dateTileFormat.formatToParts(new Date(value));
  return { month: parts.find((part) => part.type === 'month')?.value, day: parts.find((part) => part.type === 'day')?.value };
}
