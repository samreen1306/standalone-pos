import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { amounts, categories, entryNumber, getLines, payments, quantize, seedItems, shippingFee, units, webPayments } from "./commerce";
import type { Customer, Entry, Item, Kind, Selection, Snapshot } from "./commerce";

type Collection = "items" | "customers" | "entries";
type Input = Record<string, unknown>;
export type Db = postgres.TransactionSql;
export class InputError extends Error {}
let client: postgres.Sql | undefined;
let ready: Promise<unknown> | undefined;
const writeLock = 7243;

function connect() {
  const url = process.env.PANTRY_DATABASE_URL;
  if (!url) throw new Error("Set PANTRY_DATABASE_URL to the Postgres connection string.");
  // prepare: false because Supabase's transaction pooler does not support prepared statements.
  client ??= postgres(url, { prepare: false, max: 3 });
  return client;
}

async function save<T extends { id: string }>(db: Db, collection: Collection, record: T, fresh = false) {
  const data = JSON.stringify(record);
  if (fresh) await db`INSERT INTO pantry.records(collection,id,data) VALUES(${collection},${record.id},${data})`;
  else await db`INSERT INTO pantry.records(collection,id,data) VALUES(${collection},${record.id},${data})
    ON CONFLICT(collection,id) DO UPDATE SET data=excluded.data`;
}

async function list<T>(db: Db, collection: Collection): Promise<T[]> {
  const rows = await db`SELECT data FROM pantry.records WHERE collection = ${collection} ORDER BY seq`;
  return rows.map((row) => JSON.parse(String(row.data)) as T);
}
async function lookup<T>(db: Db, collection: Collection, id: string): Promise<T | undefined> {
  const [row] = await db`SELECT data FROM pantry.records WHERE collection = ${collection} AND id = ${id}`;
  return row ? JSON.parse(String(row.data)) as T : undefined;
}

async function seed(db: Db) {
  for (const item of seedItems) await save(db, "items", item, true);
  const customers: Customer[] = [
    ["Harbour Foods", "Mumbai"], ["The Copper Kitchen", "Thane"], ["Saffron House", "Mumbai"], ["North Star Caterers", "Navi Mumbai"],
  ].map(([name, address], index) => ({ id: String(index + 1), name, address, gstin: "", phone: "" }));
  for (const customer of customers) await save(db, "customers", customer, true);
  const counts: Record<Kind, number> = { invoice: 0, challan: 0, order: 0, enquiry: 0 };
  for (let days = 13; days >= 0; days--) {
    const date = new Date(Date.now() - 3 * 60 * 60 * 1000);
    date.setUTCDate(date.getUTCDate() - days);
    const customer = customers[days % customers.length];
    const make = (kind: Kind, status: string, lines: Entry["lines"], minute: number, method?: string) => {
      const id = entryNumber(kind, ++counts[kind]);
      const timestamp = new Date(date.getTime() + minute * 60_000).toISOString();
      return save(db, "entries", { id, kind, status, lines, date: timestamp, customer: customer.name, customerId: customer.id,
        delivery: 0, total: amounts(lines, 0, kind === "invoice").total, method }, true);
    };
    const product = seedItems[(days * 7) % seedItems.length];
    const lines = getLines({ [product.id]: [12, 7, 16, 8, 10, 5, 9][days % 7] }, seedItems);
    await make("invoice", days % 4 === 0 && days > 0 ? "Unpaid" : "Paid", lines, 0, days % 4 === 0 && days > 0 ? "Credit" : days % 3 ? "UPI" : "Cash");
    if (days < 6) await make("invoice", "Paid", getLines({ "item-1": [6, 2, 7, 3, 4, 2][days] }, seedItems), 40, "Card");
    if (days === 0 || days === 3) await make("order", "New", getLines({ "item-2": 2, "item-4": 1 }, seedItems), 90, "Cash on delivery");
    if (days === 0 || days === 2) await make("challan", "Dispatched", lines, 70);
    if (days === 0 || days === 4) await make("enquiry", days === 0 ? "New" : "Quoted", [], 140);
  }
}

// Tables live in a private schema so Supabase's public REST API cannot reach them.
function setup() {
  ready ??= connect().begin(async (db) => {
    await db`SELECT pg_advisory_xact_lock(${writeLock})`;
    await db`CREATE SCHEMA IF NOT EXISTS pantry`;
    await db`CREATE TABLE IF NOT EXISTS pantry.records (
      seq BIGSERIAL, collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(collection,id))`;
    await db`CREATE TABLE IF NOT EXISTS pantry.metadata (key TEXT PRIMARY KEY)`;
    await db`CREATE TABLE IF NOT EXISTS pantry.requests (key TEXT PRIMARY KEY, entry_id TEXT NOT NULL)`;
    await db`CREATE TABLE IF NOT EXISTS pantry.sessions (token TEXT PRIMARY KEY, expires BIGINT NOT NULL)`;
    if (!(await db`SELECT key FROM pantry.metadata WHERE key='initialized'`).length) {
      if (process.env.PANTRY_SEED !== "0") await seed(db);
      await db`INSERT INTO pantry.metadata VALUES ('initialized')`;
    }
  }).catch((error) => {
    ready = undefined;
    throw error;
  });
  return ready;
}

export async function transaction<T>(run: (db: Db) => Promise<T>, write = true): Promise<T> {
  await setup();
  return connect().begin(write ? "read write" : "isolation level repeatable read read only", async (db) => {
    // One writer at a time, like SQLite's BEGIN IMMEDIATE, so stock and entry numbers stay consistent.
    if (write) await db`SELECT pg_advisory_xact_lock(${writeLock})`;
    return run(db);
  }) as Promise<T>;
}

export function snapshot(): Promise<Snapshot> {
  return transaction(async (db) => ({
    items: await list<Item>(db, "items"),
    customers: await list<Customer>(db, "customers"),
    entries: (await list<Entry>(db, "entries")).sort((a, b) => b.date.localeCompare(a.date)),
  }), false);
}

export async function catalog() {
  return (await transaction((db) => list<Item>(db, "items"), false)).filter((item) => item.online);
}

function field(input: Input, name: string, max = 180, required = true) {
  const value = typeof input[name] === "string" ? input[name].trim() : "";
  if ((required && !value) || value.length > max) throw new InputError(`Enter a valid ${name}.`);
  return value;
}

function number(input: Input, name: string, max: number, decimals = 2) {
  const value = input[name];
  const scale = 10 ** decimals;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > max ||
      Math.abs(value * scale - Math.round(value * scale)) > 0.000001) throw new InputError(`Enter a valid ${name}.`);
  return value;
}

function pick(input: Input, name: string, choices: string[]) {
  const value = field(input, name);
  if (!choices.includes(value)) throw new InputError(`Choose a valid ${name}.`);
  return value;
}

async function makeEntry(db: Db, entry: Omit<Entry, "id" | "date">) {
  const prefix = entryNumber(entry.kind, 0).split("-")[0] + "-%";
  const [count] = await db`SELECT COUNT(*) AS count FROM pantry.records WHERE collection='entries' AND id LIKE ${prefix}`;
  const result = { ...entry, id: entryNumber(entry.kind, Number(count?.count) + 1), date: new Date().toISOString() };
  await save(db, "entries", result, true);
  return result;
}

async function takeItems(db: Db, input: Input, online: boolean) {
  const selection = input.lines;
  if (!selection || typeof selection !== "object" || Array.isArray(selection)) throw new InputError("Add at least one item.");
  const pairs = Object.entries(selection);
  if (!pairs.length || pairs.length > 100) throw new InputError("Select between 1 and 100 items.");
  const verified: Selection = {};
  const items: Item[] = [];
  for (const [id, quantity] of pairs) {
    const item = await lookup<Item>(db, "items", id);
    if (!item || (online && !item.online)) throw new InputError("An item is no longer available. Refresh the catalog.");
    const minimum = item.unit === "kg" ? (online ? 0.5 : 0.001) : 1;
    const amount = number({ quantity }, "quantity", 1_000_000, online && item.unit === "kg" ? 1 : item.unit === "kg" ? 3 : 0);
    if (amount > item.stock) throw new InputError(`Only ${item.stock} ${item.unit} of ${item.name} available.`);
    if (amount < minimum || (online && item.unit === "kg" && amount % 0.5 !== 0)) {
      throw new InputError(`Choose a valid quantity for ${item.name}.`);
    }
    verified[id] = amount;
    items.push(item);
  }
  const lines = getLines(verified, items);
  for (const item of items) await save(db, "items", { ...item, stock: quantize(item.stock - verified[item.id]) });
  return lines;
}

const nextStatuses: Record<string, Record<string, string[]>> = {
  order: { New: ["Confirmed", "Cancelled"], Confirmed: ["Dispatched", "Cancelled"], Dispatched: ["Delivered"] },
  challan: { Draft: ["Dispatched", "Cancelled"], Dispatched: ["Cancelled"] },
  enquiry: { New: ["Quoted", "Closed"], Quoted: ["Closed"] },
  invoice: { Unpaid: ["Paid"] },
};

export function mutate(input: Input, action: string) {
  return transaction(async (db) => {
    if (action === "customer") {
      const id = field(input, "id", 50, false);
      if (id && !(await lookup(db, "customers", id))) throw new InputError("Customer not found.");
      const customer = { id: id || randomUUID(), name: field(input, "name"), phone: field(input, "phone", 30, false),
        gstin: field(input, "gstin", 20, false).toUpperCase(), address: field(input, "address", 500, false) };
      await save(db, "customers", customer);
      return customer;
    }
    if (action === "item") {
      const id = field(input, "id", 50, false);
      const old = id ? await lookup<Item>(db, "items", id) : undefined;
      if (id && !old) throw new InputError("Item not found.");
      const sku = field(input, "sku", 50).toUpperCase();
      if ((await list<Item>(db, "items")).some((item) => item.sku === sku && item.id !== id)) throw new InputError("That SKU is already in use.");
      const unit = pick(input, "unit", units);
      const requestedStock = number(input, "stock", 1_000_000, unit === "kg" ? 3 : 0);
      const baseStock = old ? number(input, "baseStock", 1_000_000, 3) : requestedStock;
      if (old && requestedStock !== baseStock && old.stock !== baseStock) throw new InputError("Stock changed while editing. Close this form and reopen the item.");
      const stock = old && requestedStock === baseStock ? old.stock : requestedStock;
      if (old && unit !== old.unit && (await list<Entry>(db, "entries")).some((entry) =>
        (entry.kind === "order" || entry.kind === "challan") && ["New", "Confirmed", "Draft", "Dispatched"].includes(entry.status) &&
        entry.lines.some((line) => line.itemId === old.id))) throw new InputError("This item is reserved for an active delivery. Update its unit after fulfilment.");
      if (unit !== "kg" && !Number.isInteger(stock)) throw new InputError("This unit requires a whole-number stock count.");
      const imageUrl = field(input, "imageUrl", 1000, false);
      const image = imageUrl || (old?.image.startsWith("/") ? old.image : "");
      if (imageUrl && !URL.canParse(imageUrl)) throw new InputError("Enter a valid image URL.");
      if (imageUrl && new URL(imageUrl).protocol !== "https:") throw new InputError("Use an HTTPS image URL.");
      const item = { id: id || randomUUID(), name: field(input, "name"), sku, unit, category: pick(input, "category", categories),
        stock, reorder: number(input, "reorder", 1_000_000, unit === "kg" ? 3 : 0),
        price: number(input, "price", 1_000_000), tax: number(input, "tax", 100), description: field(input, "description", 500, false),
        online: input.online === true, image };
      await save(db, "items", item);
      return item;
    }
    if (action === "status" || action === "convert") {
      const id = field(input, "id", 40);
      const entry = await lookup<Entry>(db, "entries", id);
      if (!entry) throw new InputError("Transaction not found.");
      if (action === "convert") {
        if (entry.invoiceId) return lookup<Entry>(db, "entries", entry.invoiceId);
        if ((entry.kind !== "challan" || entry.status !== "Dispatched") &&
            (entry.kind !== "order" || !["Dispatched", "Delivered"].includes(entry.status))) throw new InputError("Dispatch the transaction before invoicing.");
        const method = pick(input, "method", payments);
        let customerId = entry.customerId;
        if (method === "Credit" && !customerId) {
          const existing = entry.phone && (await list<Customer>(db, "customers")).find((party) =>
            party.phone === entry.phone && party.name.toLowerCase() === entry.customer.toLowerCase());
          const customer = existing || { id: randomUUID(), name: entry.customer, phone: entry.phone || "",
            address: entry.address || "", gstin: entry.gstin || "" };
          if (!existing) await save(db, "customers", customer, true);
          customerId = customer.id;
        }
        const invoice = await makeEntry(db, { ...entry, kind: "invoice", sourceId: entry.id, method, customerId,
          status: method === "Credit" ? "Unpaid" : "Paid", total: amounts(entry.lines, entry.delivery, true).total });
        await save(db, "entries", { ...entry, invoiceId: invoice.id, status: entry.kind === "challan" ? "Invoiced" : entry.status });
        return invoice;
      }
      const status = field(input, "status", 30);
      if (status === entry.status) return entry;
      if ((entry.invoiceId && status !== "Delivered") || !nextStatuses[entry.kind]?.[entry.status]?.includes(status)) throw new InputError("This status change is unavailable.");
      if (status === "Cancelled") {
        for (const line of entry.lines) {
          const item = await lookup<Item>(db, "items", line.itemId);
          if (item) await save(db, "items", { ...item, stock: quantize(item.stock + line.quantity) });
        }
      }
      const updated = { ...entry, status };
      await save(db, "entries", updated);
      return updated;
    }

    if (!["invoice", "challan", "checkout", "enquiry"].includes(action)) throw new InputError("Unknown action.");
    const key = field(input, "requestId", 60);
    if (!/^[a-f\d-]{36}$/i.test(key)) throw new InputError("Invalid submission identifier.");
    const scopedKey = action + ":" + key;
    const [previous] = await db`SELECT entry_id FROM pantry.requests WHERE key=${scopedKey}`;
    if (previous) return lookup<Entry>(db, "entries", String(previous.entry_id));

    let entry: Entry;
    if (action === "enquiry") {
      entry = await makeEntry(db, { kind: "enquiry", customer: field(input, "name"), phone: field(input, "phone", 30),
        note: field(input, "note", 2500), status: "New", lines: [], total: 0, delivery: 0 });
    } else if (action === "checkout") {
      const customer = field(input, "name");
      const phone = field(input, "phone", 30);
      const address = field(input, "address", 500);
      const method = pick(input, "method", webPayments);
      const lines = await takeItems(db, input, true);
      const delivery = shippingFee(amounts(lines).total);
      entry = await makeEntry(db, { kind: "order", customer, phone, address, method, lines, delivery, status: "New",
        note: field(input, "note", 500, false), total: amounts(lines, delivery).total });
    } else {
      const customerId = field(input, "customerId", 50, false);
      const customer = customerId ? await lookup<Customer>(db, "customers", customerId) : undefined;
      if (customerId && !customer) throw new InputError("Select an existing customer.");
      const kind = action === "invoice" ? "invoice" : "challan";
      const method = kind === "invoice" ? pick(input, "method", payments) : undefined;
      if ((kind === "challan" || method === "Credit") && !customer) throw new InputError("Select a customer for this transaction.");
      const lines = await takeItems(db, input, false);
      const total = amounts(lines, 0, kind === "invoice").total;
      const received = method === "Cash" ? number(input, "received", 1_000_000_000) : undefined;
      if (received !== undefined && received < total) throw new InputError("Cash received is below the total.");
      entry = await makeEntry(db, { kind, customer: customer?.name || "Walk-in customer", customerId: customer?.id,
        phone: customer?.phone, address: customer?.address, gstin: customer?.gstin, method, received, lines, delivery: 0, total,
        status: kind === "challan" ? "Draft" : method === "Credit" ? "Unpaid" : "Paid",
        note: field(input, "note", 500, false) });
    }
    await db`INSERT INTO pantry.requests VALUES (${scopedKey},${entry.id})`;
    return entry;
  });
}
