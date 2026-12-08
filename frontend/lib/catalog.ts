import "server-only";
import { apiOrigin } from "./api-origin";
import type { Show } from "./types";

async function query<T>(path: string): Promise<T | null> {
  const response = await fetch(apiOrigin() + "/api" + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(4500),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("공연 정보를 불러오지 못했습니다.");
  return await response.json() as T;
}

export function getShows() {
  return query<Show[]>("/shows");
}

export function getShow(slug: string) {
  return query<Show>("/shows/" + encodeURIComponent(slug));
}
