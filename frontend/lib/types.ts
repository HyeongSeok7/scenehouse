export type Role = "PATRON" | "OPERATOR";

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export interface AuthSession {
  user: User | null;
  csrfToken: string;
  demoEnabled: boolean;
  demoOperatorEnabled: boolean;
}

export type Genre = "연극" | "무용" | "음악" | "퍼포먼스";

export interface ShowSession {
  id: number;
  startsAt: string;
  price: number;
  availableSeats: number;
  capacity: number;
  status: "OPEN" | "CLOSED" | "CANCELLED";
}

export interface Show {
  id: number;
  slug: string;
  title: string;
  genre: Genre;
  subtitle: string;
  description: string;
  durationMinutes: number;
  ageLabel: string;
  image: string;
  price: number;
  sessions: ShowSession[];
}

export interface Seat {
  id: string;
  label: string;
  row: string;
  number: number;
  status: "AVAILABLE" | "BOOKED" | "HELD";
}

export interface Availability {
  session: ShowSession;
  seats: Seat[];
}

export interface Booking {
  id: string;
  code: string;
  showTitle: string;
  showSlug: string;
  sessionId: number;
  startsAt: string;
  seats: string[];
  totalPrice: number;
  status: "CONFIRMED" | "CANCELLED" | "CHECKED_IN";
  createdAt: string;
}

export interface WaitlistEntry {
  id: string;
  showTitle: string;
  showSlug: string;
  sessionId: number;
  startsAt: string;
  status: "WAITING" | "OFFERED" | "CLAIMED" | "CANCELLED" | "EXPIRED";
  position: number;
  seat: string | null;
  offerExpiresAt: string | null;
}
