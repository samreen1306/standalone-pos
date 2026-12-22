import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { transaction } from "./database";

export const sessionName = "pantry_staff";
export const sessionAge = 60 * 60 * 12;
const fingerprint = (value: string) => createHash("sha256").update(value).digest();
const demoAccess = () => !process.env.PANTRY_STAFF_PASSWORD &&
  (process.env.NODE_ENV === "development" || process.env.PANTRY_DEMO === "1");

export async function staffAllowed(token?: string) {
  if (demoAccess()) return true;
  if (!process.env.PANTRY_STAFF_PASSWORD || !token || !/^[a-f0-9]{64}$/.test(token)) return false;
  const hash = fingerprint(token).toString("hex");
  return (await transaction((db) => db`SELECT token FROM pantry.sessions WHERE token=${hash} AND expires>${Date.now()}`, false)).length > 0;
}

let attempts = 0;
let resetAt = 0;
export async function startSession(password: string) {
  if (Date.now() > resetAt) {
    attempts = 0;
    resetAt = Date.now() + 60_000;
  }
  if (++attempts > 12) return null;
  const configured = process.env.PANTRY_STAFF_PASSWORD;
  if (!configured || !timingSafeEqual(fingerprint(password), fingerprint(configured))) return null;
  const token = randomBytes(32).toString("hex");
  await transaction(async (db) => {
    await db`DELETE FROM pantry.sessions WHERE expires<=${Date.now()}`;
    await db`INSERT INTO pantry.sessions VALUES (${fingerprint(token).toString("hex")},${Date.now() + sessionAge * 1000})`;
  });
  return token;
}

export async function endSession(token?: string) {
  if (token) await transaction((db) => db`DELETE FROM pantry.sessions WHERE token=${fingerprint(token).toString("hex")}`);
}
