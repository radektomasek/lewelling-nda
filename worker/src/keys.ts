/*
 * What the limits count as one visitor and one mailbox, and the keyed hashes that
 * stand for them. Only the hashes leave this Worker.
 */

/** One IPv4 address, or the /64 of an IPv6 one: a home usually has all of that. */
export function networkOf(ip: string): string {
  if (!ip.includes(":")) return ip;
  // ::ffff:203.0.113.1 is an IPv4 address.
  if (ip.includes(".")) return ip.slice(ip.lastIndexOf(":") + 1);
  const [head = [], tail = []] = ip.split("::").map((part) => part.split(":").filter(Boolean));
  const zeros = Array<string>(Math.max(0, 8 - head.length - tail.length)).fill("0");
  const groups = [...head, ...zeros, ...tail].slice(0, 4);
  return groups.map((group) => parseInt(group, 16).toString(16)).join(":");
}

/**
 * Where name+anything reaches name. Elsewhere it may be somebody else, or nobody, and
 * then one signup would keep another person from getting their email.
 */
const tagged = new Set([
  "gmail.com", "outlook.com", "hotmail.com", "live.com", "icloud.com", "me.com", "mac.com",
]);

/**
 * The same text for addresses that share a mailbox: no +tag at the providers above, and
 * no dots at Gmail, which ignores them and gives gmail.com and googlemail.com the same
 * mailboxes. For the hash only; listmonk gets the address as typed.
 */
export function mailboxOf(email: string): string {
  const [local = "", host = ""] = email.toLowerCase().split("@");
  const domain = host === "googlemail.com" ? "gmail.com" : host;
  // An address can start with a "+", and then it is all there is.
  const name = tagged.has(domain) ? local.replace(/(?!^)\+.*$/, "") : local;
  return `${domain === "gmail.com" ? name.replaceAll(".", "") : name}@${domain}`;
}

/** The bytes of HASH_KEY, or nothing if it is not at least 32 bytes in hex. */
export function keyBytes(text: string): Uint8Array<ArrayBuffer> | undefined {
  return /^(?:[0-9a-f]{2}){32,}$/i.test(text) ? Uint8Array.fromHex(text) : undefined;
}

/** The same text always gives the same hash, which is useless without the key. */
export async function hash(key: Uint8Array<ArrayBuffer>, value: string): Promise<string> {
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const secret = await crypto.subtle.importKey("raw", key, algorithm, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", secret, new TextEncoder().encode(value));
  return new Uint8Array(signature).toHex();
}
