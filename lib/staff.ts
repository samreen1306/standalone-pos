import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { database } from "./database";

export const sessionName = "pantry_staff";
export const sessionAge = 60 * 60 * 12;
const fingerprint = (value: string) => createHash("sha256").update(value).digest();
const demoAccess = () => !process.env.PANTRY_STAFF_PASSWORD &&
  (process.env.NODE_ENV === "development" || process.env.PANTRY_DEMO === "1");

export function staffAllowed(token?: string) {
  if (demoAccess()) return true;
  if (!process.env.PANTRY_STAFF_PASSWORD || !token || !/^[a-f0-9]{64}$/.test(token)) return false;
  return Boolean(database().prepare("SELECT token FROM sessions WHERE token=? AND expires>?")
    .get(fingerprint(token).toString("hex"), Date.now()));
}

let attempts = 0;
let resetAt = 0;
export function startSession(password: string) {
  if (Date.now() > resetAt) {
    attempts = 0;
    resetAt = Date.now() + 60_000;
  }
  if (++attempts > 12) return null;
  const configured = process.env.PANTRY_STAFF_PASSWORD;
  if (!configured || !timingSafeEqual(fingerprint(password), fingerprint(configured))) return null;
  const token = randomBytes(32).toString("hex");
  const db = database();
  db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
  db.prepare("INSERT INTO sessions VALUES (?,?)").run(fingerprint(token).toString("hex"), Date.now() + sessionAge * 1000);
  return token;
}

export function endSession(token?: string) {
  if (token) database().prepare("DELETE FROM sessions WHERE token=?").run(fingerprint(token).toString("hex"));
}
