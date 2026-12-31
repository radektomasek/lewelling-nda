import { describe, expect, test } from "vitest";
import { emailProblem, limits, nameTooLong } from "../../src/lib/validation";

/** An address of exactly this many characters. */
const long = (length: number) => `${"a".repeat(length - "@example.com".length)}@example.com`;

describe("F4: the signup rules", () => {
  test.each(["", "   ", "\t\n"])("%j is an empty address", (email) => {
    expect(emailProblem(email)).toBe("empty");
  });

  test.each([
    "name",
    "name@",
    "@example.com",
    "name@example",
    "name@example.",
    "name@.com",
    "name@example..com",
    "name@example.c",
    "na me@example.com",
    "name@@example.com",
    "a@b.com, c@d.com",
    "Name <name@example.com>",
    ".name@example.com",
    "name.@example.com",
    "first..last@example.com",
    // Only printable ASCII, so that listmonk cannot read an address differently.
    "n\u0130ck@example.com",
    "\u0085name@example.com",
    "name@example.com\u0085",
    "na\u0000me@example.com",
    "na\u200Bme@example.com",
    "josé@example.com",
    "name@bücher.example",
  ])("%j is incomplete", (email) => {
    expect(emailProblem(email)).toBe("incomplete");
  });

  test.each([
    "name@example.com",
    "  name@example.com  ",
    "first.last+news@mail.example.org",
    "o'brien@example.co.uk",
    "!#$%&'*+-/=?^_`{|}~@example.com",
    "name@xn--bcher-kva.example",
  ])("%j is accepted", (email) => {
    expect(emailProblem(email)).toBeUndefined();
  });

  test("an address is at most 254 characters, counted after trimming", () => {
    expect(emailProblem(`  ${long(limits.email)}  `)).toBeUndefined();
    expect(emailProblem(long(limits.email + 1))).toBe("incomplete");
  });

  test("a name is optional and at most 100 characters, counted after trimming", () => {
    expect(nameTooLong("")).toBe(false);
    expect(nameTooLong(`  ${"a".repeat(100)}  `)).toBe(false);
    expect(nameTooLong("a".repeat(101))).toBe(true);
  });
});
