/*
 * The signup rules of spec section 3, shared by the browser and the signup
 * Worker so that they cannot disagree.
 */
export const limits = { email: 254, name: 100 };

/**
 * The body of the Worker's 200. The browser shows success for nothing else, so
 * that a missing API, or some other page answering 200, cannot look like one.
 */
export const accepted = { ok: true } as const;

export type EmailProblem = "empty" | "incomplete";

// Parts with a dot between them, an @, then a domain with at least one dot. Only
// the printable ASCII that listmonk accepts too, so that it cannot read an address
// differently from us.
const part = "[a-z0-9!#$%&'*+/=?^_`{|}~-]";
const address = new RegExp(`^${part}+(?:\\.${part}+)*@(?:${part}+\\.)+${part}{2,}$`, "i");

/** What is wrong with an email address, or nothing. It is trimmed first. */
export function emailProblem(email: string): EmailProblem | undefined {
  const trimmed = email.trim();
  if (!trimmed) return "empty";
  if (trimmed.length > limits.email || !address.test(trimmed)) return "incomplete";
  return undefined;
}

/** A name is optional; only its length is checked, after trimming. */
export function nameTooLong(name: string): boolean {
  return name.trim().length > limits.name;
}
