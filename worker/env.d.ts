/** Gives ctx.exports and the tests' env their types. */
declare namespace Cloudflare {
  interface GlobalProps {
    mainModule: typeof import("./src/index");
    durableNamespaces: "Signups";
  }
  interface Env extends Readonly<import("./src/env").Env> {}
}
