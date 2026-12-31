/*
 * The counters behind the signup limits of spec section 3, in one Durable Object.
 * It is given keyed hashes only, never an email or IP address: what it deletes can
 * still be restored by the account's owner for 30 days.
 *
 * SQL here runs without a pause, so a check and the write that follows it are one
 * step, and signups arriving together cannot both take the last place.
 */
import { DurableObject } from "cloudflare:workers";
import type { Outcome } from "./listmonk";

const minute = 60_000;
const day = 24 * 60 * minute;

export const attempts = { most: 20, within: 10 * minute };
/**
 * How long a signup counts as under way. Longer than listmonk may take, so after this
 * its result was most likely lost. One that still arrives is recorded.
 */
const wait = 15_000;

/** How many places are used, when that calls for an alert. */
export type Milestone = number | undefined;

export type Reservation = { used: Milestone } & (
  /** Go ahead, then settle() with this id. */
  | { state: "reserved"; id: string }
  /** One was sent already, or the signup we waited for went well. */
  | { state: "done" }
  | { state: "capped" }
  /** The signup we waited for did not work, or nobody knows. */
  | { state: "failed" }
);

/**
 * A place is "held" while listmonk is asked, and then has its outcome. It is given
 * back only after "failed"; if no outcome is ever recorded, it stays taken.
 * A "repeat" is another signup of an address that had its place already.
 *
 * Only "held" and "sent" places know their address. After an unclear result it is
 * forgotten: a day of refusing it would show others that this person had tried, and
 * keep that person out.
 */
type State = "held" | Exclude<Outcome, "failed"> | "repeat";

export class Signups extends DurableObject {
  /** Signups under way, for others of the same address to wait on. */
  #underway = new Map<string, PromiseWithResolvers<Outcome>>();
  #sql = this.ctx.storage.sql;

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.#sql.exec(`
      CREATE TABLE IF NOT EXISTS attempts (ip TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS attempts_ip ON attempts (ip);
      CREATE TABLE IF NOT EXISTS places (
        id TEXT PRIMARY KEY, address TEXT, state TEXT NOT NULL, expires INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS alerts (at INTEGER PRIMARY KEY, expires INTEGER NOT NULL);
    `);
  }

  /** Counts a try from an IP address, unless it has had too many. */
  async attempt(ip: string): Promise<boolean> {
    this.#forget();
    const used = this.#count("SELECT count(*) AS n FROM attempts WHERE ip = ?", ip);
    if (used >= attempts.most) return false;
    this.#sql.exec("INSERT INTO attempts VALUES (?, ?)", ip, Date.now() + attempts.within);
    await this.#schedule();
    return true;
  }

  /** Whether the day's places are gone. Another signup may take the last one after this. */
  async full(cap: number): Promise<{ full: boolean; used: Milestone }> {
    this.#forget();
    return { full: this.#places() >= cap, used: this.#milestone(cap) };
  }

  /**
   * Takes one of the day's places. Every signup takes one, known and repeated ones
   * too: otherwise, what is left would tell a new address from a known one.
   */
  async reserve(address: string, cap: number): Promise<Reservation> {
    this.#forget();
    // First, so that at the cap a known address gets the answer any other gets.
    if (this.#places() >= cap) {
      return { state: "capped", used: this.#milestone(cap) };
    }

    const id = crypto.randomUUID();
    const [before] = this.#sql
      .exec<{ id: string; state: State; expires: number }>(
        "SELECT id, state, expires FROM places WHERE address = ?",
        address,
      )
      .toArray();
    this.#take(id, before ? null : address, "held");
    if (!before) this.#underway.set(id, Promise.withResolvers());
    await this.#schedule();
    if (!before) return { state: "reserved", id, used: this.#milestone(cap) };

    const left = before.expires - day + wait - Date.now();
    const outcome = before.state === "held" ? await this.#outcome(before.id, left) : "sent";
    if (outcome === "failed") this.#release(id);
    else this.#take(id, null, "repeat");
    const done = outcome === "sent" || outcome === "none";
    return { state: done ? "done" : "failed", used: this.#milestone(cap) };
  }

  /** Records how it went. Gives the place back only if listmonk said no. */
  async settle(id: string, address: string, outcome: Outcome, cap: number): Promise<Milestone> {
    this.#forget();
    // The day starts now, not when the place was taken, so it is never too short.
    if (outcome === "failed") this.#release(id);
    // One that needed no email does not stop a later one from getting it.
    else this.#take(id, outcome === "sent" ? address : null, outcome);
    this.#underway.get(id)?.resolve(outcome);
    this.#underway.delete(id);
    await this.#schedule();
    return this.#milestone(cap);
  }

  /** Deletes what has expired, also when nobody signs up. */
  override async alarm() {
    this.#forget();
    await this.#schedule();
  }

  #take(id: string, address: string | null, state: State) {
    const expires = Date.now() + day;
    this.#sql.exec("INSERT OR REPLACE INTO places VALUES (?, ?, ?, ?)", id, address, state, expires);
  }

  #release(id: string) {
    this.#sql.exec("DELETE FROM places WHERE id = ?", id);
  }

  /** The result of a signup under way, or "unknown" if there is none in the time left. */
  async #outcome(id: string, left: number): Promise<Outcome> {
    // Nothing to wait on if this object was restarted meanwhile.
    const result = this.#underway.get(id)?.promise;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<Outcome>((resolve) => {
      timer = setTimeout(() => resolve("unknown"), result ? left : 0);
    });
    try {
      return await Promise.race([result ?? late, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Each of 80% and 100% of the cap calls for one alert in any 24 hours. */
  #milestone(cap: number): Milestone {
    // Not the ones under way, which may be given back. After a minute they are not.
    const used = this.#count(
      "SELECT count(*) AS n FROM places WHERE state != 'held' OR expires <= ?",
      Date.now() + day - minute,
    );
    const at = [cap, Math.floor(cap * 0.8)].find((mark) => used >= mark);
    if (at === undefined) return undefined;
    if (this.#count("SELECT count(*) AS n FROM alerts WHERE at = ?", at)) return undefined;
    this.#sql.exec("INSERT INTO alerts VALUES (?, ?)", at, Date.now() + day);
    return used;
  }

  #places(): number {
    return this.#count("SELECT count(*) AS n FROM places");
  }

  #count(query: string, ...values: (string | number)[]): number {
    return this.#sql.exec<{ n: number }>(query, ...values).one().n;
  }

  #forget() {
    const now = Date.now();
    for (const table of ["attempts", "places", "alerts"]) {
      this.#sql.exec(`DELETE FROM ${table} WHERE expires <= ?`, now);
    }
    // Signups whose result was never recorded keep their place, but not their address.
    const unrecorded = this.#sql.exec<{ id: string }>(
      `UPDATE places SET address = NULL
       WHERE state = 'held' AND address IS NOT NULL AND expires <= ? RETURNING id`,
      now + day - wait,
    );
    for (const { id } of unrecorded) this.#underway.delete(id);
  }

  /** Wakes this object when the next thing expires. */
  async #schedule() {
    const next = this.#sql
      .exec<{ at: number | null }>(
        `SELECT min(expires) AS at FROM (
          SELECT expires FROM attempts UNION ALL
          SELECT expires FROM places UNION ALL
          SELECT expires FROM alerts
        )`,
      )
      .one().at;
    if (next === null) return;
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > next) await this.ctx.storage.setAlarm(next);
  }
}
