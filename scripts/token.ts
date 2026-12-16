// npm run -s token -- kiran supervisor: prints a one-hour session token for the demo. Stands in for company sign-in (SSO).
// Works once apps/gateway/src/session.ts exists, and needs the same SESSION_SECRET as the gateway.
const [sub = "kiran", role = "supervisor"] = process.argv.slice(2);
const secret = process.env.SESSION_SECRET;
if (!secret) { console.error("✗ set SESSION_SECRET first (same value as the gateway)"); process.exit(1); }
const path = "../apps/gateway/src/session.js";
const mod = await import(path).catch(() => null);
if (!mod) { console.error("✗ apps/gateway/src/session.ts doesn't exist yet: that's the fix"); process.exit(1); }
console.log(mod.issueToken({ sub, role }, secret, 3600));
export {};
