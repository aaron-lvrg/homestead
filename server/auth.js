// Sign-in. On for every new install: whoever opens it first makes the first account, and invites the other person from Settings.
// An install from before that, with no accounts, stays open until someone makes one (Settings, or the notice on Today).
//   AUTH_DISABLED=true         no sign-in at all, for a private network
//   AUTH_SECRET=...            signs the sessions. Made and kept in the database if it isn't set
//   AUTH_URL=https://...       the address people open the app on (needed for Google/GitHub/OIDC callbacks)
//   AUTH_ALLOWED_EMAILS=a@x,b@y  only these may sign in. With Google and the like they don't need an invite
//   AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET, AUTH_GITHUB_ID / AUTH_GITHUB_SECRET
//   AUTH_OIDC_ISSUER / AUTH_OIDC_ID / AUTH_OIDC_SECRET / AUTH_OIDC_NAME   Authentik, Authelia, Keycloak, Pocket ID...
//   AUTH_DISABLE_PASSWORD=true  social / OIDC only
//   AUTH_PROXY_HEADER=Remote-User  trust a header set by a forward-auth proxy instead. Only safe when the app
//                                  can't be reached except through that proxy.
import { createHash, randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { getMigrations } from "better-auth/db/migration";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { proxyEmail } from "./guard.js";

// Better Auth's own tables. Kept out of the generic /api/:table CRUD, export and restore.
export const AUTH_TABLES = ["user", "session", "account", "verification"];

const INVITE_DAYS = 7;
const hashCode = (c) => createHash("sha256").update(String(c)).digest("hex");
const cookie = (header, name) => String(header || "").split(";").map((c) => c.trim()).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

// secret: used when AUTH_SECRET isn't set. required: a new install, so nothing is open even before the first account.
export async function setupAuth(pool, { secret, required = false } = {}, env = process.env) {
  const allowList = (env.AUTH_ALLOWED_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const emailOk = (email) => !allowList.length || allowList.includes(String(email || "").toLowerCase());
  const proxyHeader = env.AUTH_PROXY_HEADER?.trim().toLowerCase();

  const proxy = !!proxyHeader && !env.AUTH_SECRET;
  if (proxy || env.AUTH_DISABLED === "true") {
    return {
      config: async () => ({ enabled: proxy, proxy, password: false, providers: [] }),
      handler: null,
      // proxy mode trusts the header outright; the reverse proxy is the gate
      allowed: async (req) => !proxy || (!!req.headers[proxyHeader] && emailOk(proxyEmail(req.headers, proxyHeader))),
    };
  }

  const count = async () => Number((await pool.query(`SELECT count(*) FROM "user"`)).rows[0].count);
  let on = required || !!env.AUTH_SECRET;
  const isOn = async () => (on ||= (await count()) > 0); // the first account turns it on for good

  // One invite at a time, used up by the account it lets in. Only its hash is stored.
  const takeInvite = async (code) => !!code && (await pool.query(
    "DELETE FROM settings WHERE id = 'invite' AND value->>'hash' = $1 AND (value->>'expires')::timestamptz > now()", [hashCode(code)])).rowCount > 0;
  const invite = async () => {
    const code = randomBytes(18).toString("base64url");
    await pool.query("INSERT INTO settings (id, value) VALUES ('invite', $1) ON CONFLICT (id) DO UPDATE SET value = $1",
      [JSON.stringify({ hash: hashCode(code), expires: new Date(Date.now() + INVITE_DAYS * 86400e3).toISOString() })]);
    return { code, days: INVITE_DAYS };
  };

  const socialProviders = {};
  if (env.AUTH_GOOGLE_ID) socialProviders.google = { clientId: env.AUTH_GOOGLE_ID, clientSecret: env.AUTH_GOOGLE_SECRET };
  if (env.AUTH_GITHUB_ID) socialProviders.github = { clientId: env.AUTH_GITHUB_ID, clientSecret: env.AUTH_GITHUB_SECRET };
  const oidc = env.AUTH_OIDC_ISSUER && env.AUTH_OIDC_ID;
  const password = env.AUTH_DISABLE_PASSWORD !== "true";

  const auth = betterAuth({
    database: pool,
    secret: env.AUTH_SECRET || secret,
    baseURL: env.AUTH_URL || undefined,
    basePath: "/api/auth",
    logger: { level: "error" }, // it warns about a missing AUTH_URL on every start, which is a fine way to run this
    // Without AUTH_URL, a page may only call the address it was itself loaded from. https too, as a proxy in front may add it
    trustedOrigins: (request) => { const host = request?.headers.get("host"); return env.AUTH_URL ? [env.AUTH_URL] : host ? [`http://${host}`, `https://${host}`] : []; },
    advanced: { useSecureCookies: /^https:/.test(env.AUTH_URL || "") }, // browsers drop secure cookies on a plain http:// home network
    emailAndPassword: { enabled: password, minPasswordLength: 8 },
    rateLimit: { enabled: true }, // otherwise it's only on when NODE_ENV is production
    socialProviders,
    session: { expiresIn: 60 * 60 * 24 * 60, cookieCache: { enabled: true, maxAge: 5 * 60 } }, // 60 days, checked against the db every 5 min
    plugins: oidc ? [genericOAuth({ config: [{
      providerId: "oidc", name: env.AUTH_OIDC_NAME || "Single sign-on", clientId: env.AUTH_OIDC_ID, clientSecret: env.AUTH_OIDC_SECRET,
      discoveryUrl: `${env.AUTH_OIDC_ISSUER.replace(/\/$/, "")}/.well-known/openid-configuration`, scopes: ["openid", "email", "profile"],
    }] })] : [],
    databaseHooks: { user: { create: { before: async (user, ctx) => {
      if (!emailOk(user.email)) throw new APIError("FORBIDDEN", { message: "This email isn't on this household's list" });
      // Google and the like have checked the address is theirs. Nobody checks one typed in with a password, so that needs an invite too
      if (allowList.length && ctx?.path && !ctx.path.startsWith("/sign-up")) return;
      if ((await count()) === 0) { // two people pressing the button at the same moment: only one of them is first
        const { rowCount } = await pool.query(`INSERT INTO settings (id, value) VALUES ('first-account', to_jsonb(now())) ON CONFLICT (id)
          DO UPDATE SET value = to_jsonb(now()) WHERE (settings.value #>> '{}')::timestamptz < now() - interval '10 seconds'`);
        if (!rowCount) throw new APIError("FORBIDDEN", { message: "Someone else is making the first account. Try again in a few seconds" });
      } else { // the first account is free, the next needs an invite
        const headers = ctx?.headers ?? ctx?.request?.headers;
        if (!(await takeInvite(headers?.get("x-invite") || cookie(headers?.get("cookie"), "homestead-invite")))) // the cookie is for Google and the like
          throw new APIError("FORBIDDEN", { message: "You need an invite link. Ask someone who already has an account to make one in Settings" });
      }
    } } } },
  });
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations(); // creates/updates Better Auth's tables, idempotent

  return {
    // setup: nobody has an account yet. open: anyone can get in, because this install is from before sign-in was on
    config: async () => ({ enabled: await isOn(), open: !(await isOn()), setup: (await count()) === 0, anyone: allowList.length > 0 && !password, proxy: false, password, providers: [
      ...Object.keys(socialProviders).map((id) => ({ id, name: id === "google" ? "Google" : "GitHub" })),
      ...(oidc ? [{ id: "oidc", name: env.AUTH_OIDC_NAME || "Single sign-on" }] : []),
    ] }),
    auth, invite,
    accounts: async () => (await pool.query(`SELECT name, email FROM "user" ORDER BY "createdAt"`)).rows,
    handler: toNodeHandler(auth),
    allowed: async (req) => {
      if (!(await isOn())) return true;
      const s = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) }).catch(() => null);
      return !!s && emailOk(s.user.email);
    },
  };
}
