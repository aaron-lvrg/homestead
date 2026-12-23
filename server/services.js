import { readFile } from "node:fs/promises";
import { askApi } from "./ask.js";
import { AUTH_TABLES, setupAuth } from "./auth.js";
import { COL_TYPES, COLS, db, getSetting, putSetting } from "./db.js";
import { readJson, send } from "./http.js";
import { privacy, redact } from "./privacy.js";
import { publicApi } from "./public-api.js";
import { createRow, deleteRow, updateRow } from "./rows.js";
import { updateChecker } from "./update.js";

const { rows: login } = await db.query("SELECT id, value FROM settings WHERE id IN ('login', 'auth-secret')");
export const auth = await setupAuth(db, { secret: login.find((r) => r.id === "auth-secret").value, required: login.some((r) => r.id === "login") });
for (const t of AUTH_TABLES) delete COLS[t]; // sign-in data never goes through the generic API

export const { version: VERSION } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
export const update = updateChecker(VERSION);

export const pub = publicApi({ db, COLS, COL_TYPES, send, readJson, redact, privacy, createRow, updateRow, deleteRow, getSetting });

export const ask = askApi({ getSetting, putSetting, dropSetting: (id) => db.query("DELETE FROM settings WHERE id = $1", [id]), tools: pub.readTools, columns: COLS, send, readJson });
