import type { ShowSession } from "./types";

const date = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul" });
const time = new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" });
const yearDate = new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "short", timeZone: "Asia/Seoul" });
const money = new Intl.NumberFormat("ko-KR");

export function showDate(iso: string) {
  return date.format(new Date(iso));
}

export function showTime(iso: string) {
  return time.format(new Date(iso));
}

export function longDate(iso: string) {
  return yearDate.format(new Date(iso)) + " · " + showTime(iso);
}

export function won(amount: number) {
  return money.format(amount) + "원";
}

export function futureSessions(sessions: ShowSession[]) {
  return sessions.filter(session => new Date(session.startsAt).getTime() > Date.now())
    .sort((first, second) => first.startsAt.localeCompare(second.startsAt));
}

export function sessionLabel(session: ShowSession) {
  if (session.status === "CANCELLED") return "공연 취소";
  if (session.status === "CLOSED") return "예매 마감";
  if (session.availableSeats === 0) return "매진 · 대기 신청";
  if (session.availableSeats <= 5) return session.availableSeats + "석 남음";
  return "예매 가능";
}

export function safeDestination(value: string | null | undefined) {
  if (!value) return null;
  return /^\/(?:studio|tickets|shows(?:\/[a-z0-9-]+)?)(?:\?[a-z0-9%=&_-]*)?(?:#reservation)?$/.test(value) ? value : null;
}
