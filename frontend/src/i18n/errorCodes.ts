import type { TFunction } from "i18next";
import { ApiError } from "../api/client";

const KNOWN_ERROR_CODES = new Set([
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VALIDATION_ERROR",
  "QUEUE_GATEKEEPER_PAUSED",
  "ALREADY_IN_QUEUE",
  "SLOT_FULL",
  "COUNTER_BUSY",
  "NO_WAITING_TICKETS",
  "QR_INVALID_SIGNATURE",
  "QR_EXPIRED",
  "QR_REPLAY_DETECTED",
  "INSUFFICIENT_POINTS",
  "DUPLICATE_FEEDBACK",
  "INSUFFICIENT_TRAINING_DATA",
  "RATE_LIMITED",
  "SECTOR_EXISTS",
  "TICKET_NOT_WAITING",
  "APPOINTMENT_NOT_BOOKED",
  "INVALID_CREDENTIALS",
  "EMAIL_OR_PHONE_EXISTS",
  "HTTP_ERROR",
]);

/**
 * Translate a backend standardized error code into the active EN/HI/TE locale
 * instead of displaying raw English API strings.
 */
export function translateApiError(t: TFunction, err: unknown): string {
  if (err instanceof ApiError) {
    const key = KNOWN_ERROR_CODES.has(err.code) ? `errors.${err.code}` : "errors.HTTP_ERROR";
    return t(key, { defaultValue: t("errors.HTTP_ERROR") });
  }
  return t("errors.NETWORK_ERROR");
}
