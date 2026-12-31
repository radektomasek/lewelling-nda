import type { AlertSender } from "./alert";

/** What cloudflare.config.ts gives the Worker. The optional ones may be missing. */
export interface Env {
  /** Signups in any 24 hours. */
  DAILY_CAP: number;
  /** The least time an answer takes, so that how long it takes gives nothing away. */
  MIN_ANSWER_MS: number;
  LISTMONK_URL?: string;
  LISTMONK_LIST?: string;
  /** At least 32 random bytes, in hex. */
  HASH_KEY?: string;
  /** Connected in P11. */
  ALERTS?: AlertSender;
}
