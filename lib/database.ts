import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { amounts, categories, entryNumber, getLines, payments, quantize, seedItems, shippingFee, units, webPayments } from "./commerce";
import type { Customer, Entry, Item, Kind, Selection, Snapshot } from "./commerce";

type Collection = "items" | "customers" | "entries";
type Input = Record<string, unknown>;
export class InputError extends Error {}
let instance: DatabaseSync | undefined;

function transaction<T>(db: DatabaseSync, run: () => T, write = true) {
  db.exec(write ? "BEGIN IMMEDIATE" : "BEGIN");
  try {
    const result = run();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function save<T extends { id: string }>(db: DatabaseSync, collection: Collection, record: T, fresh = false) {
  const statement = fresh ? "INSERT INTO records(collection,id,data) VALUES(?,?,?)" :
    "INSERT INTO records(collection,id,data) VALUES(?,?,?) ON CONFLICT(collection,id) DO UPDATE SET data=excluded.data";
  db.prepare(statement).run(collection, record.id, JSON.stringify(record));
}

function list<T>(db: DatabaseSync, collection: Collection): T[] {
  return db.prepare("SELECT data FROM records WHERE collection = ? ORDER BY rowid").all(collection)
    .map((row) => JSON.parse(String(row.data)) as T);
}
function lookup<T>(db: DatabaseSync, collection: Collection, id: string): T | undefined {
  const row = db.prepare("SELECT data FROM records WHERE collection = ? AND id = ?").get(collection, id);
  return row ? JSON.parse(String(row.data)) as T : undefined;
}

function seed(db: DatabaseSync) {
  seedItems.forEach((item) => save(db, "items", item, true));
  const customers: Customer[] = [
    ["Harbour Foods", "Mumbai"], ["The Copper Kitchen", "Thane"], ["Saffron House", "Mumbai"], ["North Star Caterers", "Navi Mumbai"],
  ].map(([name, address], index) => ({ id: String(index + 1), name, address, gstin: "", phone: "" }));
  customers.forEach((customer) => save(db, "customers", customer, true));
  const counts: Record<Kind, number> = { invoice: 0, challan: 0, order: 0, enquiry: 0 };
  for (let days = 13; days >= 0; days--) {
    const date = new Date(Date.now() - 3 * 60 * 60 * 1000);
    date.setUTCDate(date.getUTCDate() - days);
    const customer = customers[days % customers.length];
    const make = (kind: Kind, status: string, lines: Entry["lines"], minute: number, method?: string) => {
      const id = entryNumber(kind, ++counts[kind]);
      const timestamp = new Date(date.getTime() + minute * 60_000).toISOString();
      save(db, "entries", { id, kind, status, lines, date: timestamp, customer: customer.name, customerId: customer.id,
        delivery: 0, total: amounts(lines, 0, kind === "invoice").total, method }, true);
    };
    const product = seedItems[(days * 7) % seedItems.length];
    const lines = getLines({ [product.id]: [12, 7, 16, 8, 10, 5, 9][days % 7] }, seedItems);
    make("invoice", days % 4 === 0 && days > 0 ? "Unpaid" : "Paid", lines, 0, days % 4 === 0 && days > 0 ? "Credit" : days % 3 ? "UPI" : "Cash");
    if (days < 6) make("invoice", "Paid", getLines({ "item-1": [6, 2, 7, 3, 4, 2][days] }, seedItems), 40, "Card");
    if (days === 0 || days === 3) make("order", "New", getLines({ "item-2": 2, "item-4": 1 }, seedItems), 90, "Cash on delivery");
    if (days === 0 || days === 2) make("challan", "Dispatched", lines, 70);
    if (days === 0 || days === 4) make("enquiry", days === 0 ? "New" : "Quoted", [], 140);
  }
}

export function database() {
  if (instance) return instance;
  // The SQLite file is created at run time on the host's writable disk.
  const file = resolve(/* turbopackIgnore: true */ process.env.PANTRY_DB || ".data/pantry.sqlite");
  mkdirSync(dirname(file), { recursive: true });
  const opened = new DatabaseSync(file);
  try {
    opened.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS records (
        collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL,
        PRIMARY KEY(collection,id)
      );
      CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS requests (key TEXT PRIMARY KEY, entry_id TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    `);
    transaction(opened, () => {
      if (!opened.prepare("SELECT key FROM metadata WHERE key='initialized'").get()) {
        if (process.env.PANTRY_SEED !== "0") seed(opened);
        opened.prepare("INSERT INTO metadata VALUES ('initialized')").run();
      }
    });
  } catch (error) {
    opened.close();
    throw error;
  }
  instance = opened;
  return opened;
}

export function snapshot(): Snapshot {
  const db = database();
  return transaction(db, () => ({
    items: list<Item>(db, "items"),
    customers: list<Customer>(db, "customers"),
    entries: list<Entry>(db, "entries").sort((a, b) => b.date.localeCompare(a.date)),
  }), false);
}

export function catalog() {
  return list<Item>(database(), "items").filter((item) => item.online);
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

function makeEntry(db: DatabaseSync, entry: Omit<Entry, "id" | "date">) {
  const count = db.prepare("SELECT COUNT(*) AS count FROM records WHERE collection='entries' AND id LIKE ?")
    .get(entryNumber(entry.kind, 0).split("-")[0] + "-%");
  const result = { ...entry, id: entryNumber(entry.kind, Number(count?.count) + 1), date: new Date().toISOString() };
  save(db, "entries", result, true);
  return result;
}

function takeItems(db: DatabaseSync, input: Input, online: boolean) {
  const selection = input.lines;
  if (!selection || typeof selection !== "object" || Array.isArray(selection)) throw new InputError("Add at least one item.");
  const pairs = Object.entries(selection);
  if (!pairs.length || pairs.length > 100) throw new InputError("Select between 1 and 100 items.");
  const verified: Selection = {};
  const items = pairs.map(([id, quantity]) => {
    const item = lookup<Item>(db, "items", id);
    if (!item || (online && !item.online)) throw new InputError("An item is no longer available. Refresh the catalog.");
    const minimum = item.unit === "kg" ? (online ? 0.5 : 0.001) : 1;
    const amount = number({ quantity }, "quantity", 1_000_000, online && item.unit === "kg" ? 1 : item.unit === "kg" ? 3 : 0);
    if (amount > item.stock) throw new InputError(`Only ${item.stock} ${item.unit} of ${item.name} available.`);
    if (amount < minimum || (online && item.unit === "kg" && amount % 0.5 !== 0)) {
      throw new InputError(`Choose a valid quantity for ${item.name}.`);
    }
    verified[id] = amount;
    return item;
  });
  const lines = getLines(verified, items);
  items.forEach((item) => save(db, "items", { ...item, stock: quantize(item.stock - verified[item.id]) }));
  return lines;
}

const nextStatuses: Record<string, Record<string, string[]>> = {
  order: { New: ["Confirmed", "Cancelled"], Confirmed: ["Dispatched", "Cancelled"], Dispatched: ["Delivered"] },
  challan: { Draft: ["Dispatched", "Cancelled"], Dispatched: ["Cancelled"] },
  enquiry: { New: ["Quoted", "Closed"], Quoted: ["Closed"] },
  invoice: { Unpaid: ["Paid"] },
};

export function mutate(input: Input, action: string) {
  const db = database();
  return transaction(db, () => {
    if (action === "customer") {
      const id = field(input, "id", 50, false);
      if (id && !lookup(db, "customers", id)) throw new InputError("Customer not found.");
      const customer = { id: id || randomUUID(), name: field(input, "name"), phone: field(input, "phone", 30, false),
        gstin: field(input, "gstin", 20, false).toUpperCase(), address: field(input, "address", 500, false) };
      save(db, "customers", customer);
      return customer;
    }
    if (action === "item") {
      const id = field(input, "id", 50, false);
      const old = id ? lookup<Item>(db, "items", id) : undefined;
      if (id && !old) throw new InputError("Item not found.");
      const sku = field(input, "sku", 50).toUpperCase();
      if (list<Item>(db, "items").some((item) => item.sku === sku && item.id !== id)) throw new InputError("That SKU is already in use.");
      const unit = pick(input, "unit", units);
      const requestedStock = number(input, "stock", 1_000_000, unit === "kg" ? 3 : 0);
      const baseStock = old ? number(input, "baseStock", 1_000_000, 3) : requestedStock;
      if (old && requestedStock !== baseStock && old.stock !== baseStock) throw new InputError("Stock changed while editing. Close this form and reopen the item.");
      const stock = old && requestedStock === baseStock ? old.stock : requestedStock;
      if (old && unit !== old.unit && list<Entry>(db, "entries").some((entry) =>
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
      save(db, "items", item);
      return item;
    }
    if (action === "status" || action === "convert") {
      const id = field(input, "id", 40);
      const entry = lookup<Entry>(db, "entries", id);
      if (!entry) throw new InputError("Transaction not found.");
      if (action === "convert") {
        if (entry.invoiceId) return lookup<Entry>(db, "entries", entry.invoiceId);
        if ((entry.kind !== "challan" || entry.status !== "Dispatched") &&
            (entry.kind !== "order" || !["Dispatched", "Delivered"].includes(entry.status))) throw new InputError("Dispatch the transaction before invoicing.");
        const method = pick(input, "method", payments);
        let customerId = entry.customerId;
        if (method === "Credit" && !customerId) {
          const existing = entry.phone && list<Customer>(db, "customers").find((party) =>
            party.phone === entry.phone && party.name.toLowerCase() === entry.customer.toLowerCase());
          const customer = existing || { id: randomUUID(), name: entry.customer, phone: entry.phone || "",
            address: entry.address || "", gstin: entry.gstin || "" };
          if (!existing) save(db, "customers", customer, true);
          customerId = customer.id;
        }
        const invoice = makeEntry(db, { ...entry, kind: "invoice", sourceId: entry.id, method, customerId,
          status: method === "Credit" ? "Unpaid" : "Paid", total: amounts(entry.lines, entry.delivery, true).total });
        save(db, "entries", { ...entry, invoiceId: invoice.id, status: entry.kind === "challan" ? "Invoiced" : entry.status });
        return invoice;
      }
      const status = field(input, "status", 30);
      if (status === entry.status) return entry;
      if ((entry.invoiceId && status !== "Delivered") || !nextStatuses[entry.kind]?.[entry.status]?.includes(status)) throw new InputError("This status change is unavailable.");
      if (status === "Cancelled") {
        for (const line of entry.lines) {
          const item = lookup<Item>(db, "items", line.itemId);
          if (item) save(db, "items", { ...item, stock: quantize(item.stock + line.quantity) });
        }
      }
      const updated = { ...entry, status };
      save(db, "entries", updated);
      return updated;
    }

    if (!["invoice", "challan", "checkout", "enquiry"].includes(action)) throw new InputError("Unknown action.");
    const key = field(input, "requestId", 60);
    if (!/^[a-f\d-]{36}$/i.test(key)) throw new InputError("Invalid submission identifier.");
    const scopedKey = action + ":" + key;
    const previous = db.prepare("SELECT entry_id FROM requests WHERE key=?").get(scopedKey);
    if (previous) return lookup<Entry>(db, "entries", String(previous.entry_id));

    let entry: Entry;
    if (action === "enquiry") {
      entry = makeEntry(db, { kind: "enquiry", customer: field(input, "name"), phone: field(input, "phone", 30),
        note: field(input, "note", 2500), status: "New", lines: [], total: 0, delivery: 0 });
    } else if (action === "checkout") {
      const customer = field(input, "name");
      const phone = field(input, "phone", 30);
      const address = field(input, "address", 500);
      const method = pick(input, "method", webPayments);
      const lines = takeItems(db, input, true);
      const delivery = shippingFee(amounts(lines).total);
      entry = makeEntry(db, { kind: "order", customer, phone, address, method, lines, delivery, status: "New",
        note: field(input, "note", 500, false), total: amounts(lines, delivery).total });
    } else {
      const customerId = field(input, "customerId", 50, false);
      const customer = customerId ? lookup<Customer>(db, "customers", customerId) : undefined;
      if (customerId && !customer) throw new InputError("Select an existing customer.");
      const kind = action === "invoice" ? "invoice" : "challan";
      const method = kind === "invoice" ? pick(input, "method", payments) : undefined;
      if ((kind === "challan" || method === "Credit") && !customer) throw new InputError("Select a customer for this transaction.");
      const lines = takeItems(db, input, false);
      const total = amounts(lines, 0, kind === "invoice").total;
      const received = method === "Cash" ? number(input, "received", 1_000_000_000) : undefined;
      if (received !== undefined && received < total) throw new InputError("Cash received is below the total.");
      entry = makeEntry(db, { kind, customer: customer?.name || "Walk-in customer", customerId: customer?.id,
        phone: customer?.phone, address: customer?.address, gstin: customer?.gstin, method, received, lines, delivery: 0, total,
        status: kind === "challan" ? "Draft" : method === "Credit" ? "Unpaid" : "Paid",
        note: field(input, "note", 500, false) });
    }
    db.prepare("INSERT INTO requests VALUES (?,?)").run(scopedKey, entry.id);
    return entry;
  });
}
