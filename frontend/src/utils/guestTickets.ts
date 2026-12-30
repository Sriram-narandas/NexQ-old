import type { QRPass, TicketInfo } from "../types";

export interface StoredGuestTicket {
  ticket_token: string;
  ticket: TicketInfo;
  qr_pass: QRPass;
  saved_at: string;
}

const STORAGE_KEY = "nexq_guest_tickets";

function readAll(): Record<string, StoredGuestTicket> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveGuestTicket(entry: StoredGuestTicket): void {
  const map = readAll();
  map[entry.ticket.ticket_id] = entry;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function getGuestTicket(ticketId: string): StoredGuestTicket | null {
  const map = readAll();
  return map[ticketId] ?? null;
}

export function getLatestGuestTicket(): StoredGuestTicket | null {
  const entries = Object.values(readAll());
  if (entries.length === 0) return null;
  entries.sort((a, b) => b.saved_at.localeCompare(a.saved_at));
  return entries[0];
}

export function updateGuestTicketState(ticketId: string, ticket: TicketInfo, qrPass?: QRPass | null): void {
  const map = readAll();
  const existing = map[ticketId];
  if (!existing) return;
  map[ticketId] = {
    ...existing,
    ticket,
    qr_pass: qrPass ?? existing.qr_pass,
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function removeGuestTicket(ticketId: string): void {
  const map = readAll();
  delete map[ticketId];
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}
