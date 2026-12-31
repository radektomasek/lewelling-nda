/** Set by astro.config.mjs. Empty except in tests, which stand in for the City. */
declare const __CITY_PAGE__: string;

declare module "cloudflare:workers" {
  /** The bindings in cloudflare.config.ts. */
  export const env: { SIGNUP: { fetch(request: Request): Promise<Response> } };
}
