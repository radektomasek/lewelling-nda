/* What the tunnel lets through, and what it must not: infra/fly/tunnel.yml. */
export const news = "https://news.lewellingmilwaukie.org";
export const admin = "https://admin.lewellingmilwaukie.org";

const one = "11111111-2222-4333-8444-555555555555";
export const noCampaign = "00000000-0000-0000-0000-000000000000";

/** Open to everyone. */
export const open = [
  `/subscription/optin/${one}`,
  `/subscription/optin/${one}?l=${one}`,
  `/subscription/${one}/${one}`,
  `/subscription/${noCampaign}/${one}?manage=true`,
  "/public/static/email-logo.png",
  "/public/static/site.css?v=1",
  "/public/static/logo.svg",
  "/public/static/open-sans-latin-400-normal.woff2",
  "/uploads/picnic.jpg",
];

/** Nobody gets to these at the public address. */
export const closed = [
  "/", "/health", "/robots.txt",
  "/admin", "/admin/", "/admin/login", "/admin/login/twofa", "/admin/forgot", "/admin/reset",
  "/api/lists", "/api/settings", "/api/subscribers", "/api/public/lists", "/api/public/subscription",
  "/api/public/archive", "/api/public/captcha/altcha", "/webhooks/service/azure", "/auth/oidc",
  // listmonk's own signup page, which would get around the limits.
  "/subscription/form", "/subscription", "/subscription/",
  `/subscription/export/${one}`, `/subscription/wipe/${one}`,
  `/subscription/optin/${one}/more`, `/subscription/${one}`, `/more/subscription/optin/${one}`,
  `/link/${one}/${one}/${one}`, `/campaign/${one}/${one}`, `/campaign/${one}/${one}/px.png`, "/archive",
  "/public/custom.js", "/public/static", "/public/static/", "/uploads", "/uploads/",
  // Written to look like an open one.
  "//admin/login", "/uploads/../admin/login", "/public/static/../../api/lists",
  "/uploads/%2e%2e/admin/login", "/uploads/%2e%2e%2fadmin%2flogin", "/uploads/..%2fadmin%2flogin",
  "/uploads/..\\admin", `/subscription/optin/${one}/../../form`, `/subscription/optin/${one}%2f..%2f..%2fform`,
  "/uploads/x;/../../admin", "/subscription/optin/..%2fform",
];

/** At the admin address, these two want the Worker's token. All else wants a person. */
export const forTheWorker = ["/api/public/lists", "/api/public/subscription"];
export const forPeople = [
  "/", "/admin", "/admin/login", "/admin/login/twofa", "/admin/forgot", "/admin/reset", "/api/settings",
  "/api/subscribers", "/api/public/captcha/altcha", "/api/public/lists/", "/api/public/lists/more",
  "/api/public/lists/../../settings", "/api/public/lists%2f..%2f..%2fsettings", "/subscription/form",
  "/public/static/site.css", "/uploads/picnic.jpg", "/health",
];
