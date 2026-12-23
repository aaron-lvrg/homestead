// Forgot your password? On the server:  docker compose exec app node reset-password.js you@example.com
// Prints a new one and signs that person out everywhere. They can change it in Settings → Data.
import { randomBytes } from "node:crypto";
import pg from "pg";
import { setupAuth } from "./auth.js";

const email = String(process.argv[2] || "").trim().toLowerCase();
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const { auth, accounts } = await setupAuth(db, { secret: randomBytes(32).toString("hex") });
const done = async (code, text) => { console.log(text); await db.end(); process.exit(code); };
if (!auth) await done(1, "Sign-in is off or handled by your proxy, so there are no passwords to reset.");
const { internalAdapter, password } = await auth.$context;
const found = email && (await internalAdapter.findUserByEmail(email, { includeAccounts: true }));
if (!found) await done(1, `Usage: node reset-password.js <email>\nAccounts here: ${(await accounts()).map((a) => a.email).join(", ") || "none yet"}`);
const fresh = randomBytes(12).toString("base64url"), hash = await password.hash(fresh);
if (found.accounts.some((a) => a.providerId === "credential")) await internalAdapter.updatePassword(found.user.id, hash);
else await internalAdapter.linkAccount({ userId: found.user.id, providerId: "credential", accountId: found.user.id, password: hash }); // only had Google or similar
await internalAdapter.deleteUserSessions(found.user.id);
await done(0, `New password for ${email}: ${fresh}\nSign in with it, then change it in Settings → Data.`);
