export const categories = ["Dry Fruits", "Whole Spices", "Ground Spices", "Rice & Grains", "Tea"];
export const units = ["kg", "g", "box", "bag", "pkt"];
export const payments = ["Cash", "UPI", "Card", "Credit"];
export const webPayments = ["Cash on delivery", "UPI on delivery"];

export type Item = {
  id: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  price: number;
  tax: number;
  stock: number;
  reorder: number;
  online: boolean;
  description: string;
  image: string;
};
export type Customer = { id: string; name: string; phone: string; gstin: string; address: string };
export type Selection = Record<string, number>;
export type Line = { itemId: string; name: string; unit: string; quantity: number; price: number; tax: number };
export type Kind = "invoice" | "order" | "challan" | "enquiry";
export type Entry = {
  id: string;
  kind: Kind;
  customer: string;
  customerId?: string;
  phone?: string;
  address?: string;
  gstin?: string;
  method?: string;
  note?: string;
  received?: number;
  lines: Line[];
  date: string;
  status: string;
  delivery: number;
  total: number;
  invoiceId?: string;
  sourceId?: string;
};
export type Snapshot = { items: Item[]; customers: Customer[]; entries: Entry[] };

export const currency = (value: number, decimals = 0) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
export const quantize = (value: number) => Math.round(value * 1000) / 1000;
export const quantityStep = (unit: string) => unit === "kg" ? 0.5 : 1;
export const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export const dayKey = (date: Date | string = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(date));
export const displayDate = (date: Date | string, options?: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", ...options, timeZone: "Asia/Kolkata" }).format(new Date(date));

export function getLines(selection: Selection, items: Item[]): Line[] {
  return items.filter((item) => selection[item.id] > 0).map((item) => ({
    itemId: item.id, name: item.name, unit: item.unit, quantity: selection[item.id], price: item.price, tax: item.tax,
  }));
}

export function amounts(lines: Line[], delivery = 0, roundTotal = false) {
  let subtotal = 0;
  let tax = 0;
  for (const line of lines) {
    const base = roundMoney(line.price * line.quantity);
    subtotal += base;
    tax += roundMoney(base * line.tax / 100);
  }
  subtotal = roundMoney(subtotal);
  tax = roundMoney(tax);
  const gross = roundMoney(subtotal + tax + delivery);
  const total = roundTotal ? Math.round(gross) : gross;
  return { subtotal, tax, total, adjustment: roundMoney(total - gross) };
}

export const shippingFee = (total: number) => total > 0 && total < 2000 ? 80 : 0;
export const kindLabel: Record<Kind, string> = { invoice: "Sales invoice", order: "Online order", challan: "Delivery challan", enquiry: "Bulk enquiry" };
export const prefix: Record<Kind, string> = { invoice: "INV", order: "WEB", challan: "DC", enquiry: "ENQ" };
export const entryNumber = (kind: Kind, count: number) => `${prefix[kind]}-${String(count).padStart(4, "0")}`;

export const seedItems: Item[] = [
  ["California Almonds", "ALM-01", 0, "kg", 820, 12, 64, 12, "Crunchy whole almonds with a naturally sweet finish.", "almonds"],
  ["Whole Cashews W240", "CSH-02", 0, "kg", 960, 5, 36, 8, "Creamy whole cashews, ideal for snacking or gifting.", "cashews"],
  ["Kimia Dates", "DAT-03", 0, "box", 450, 12, 6, 12, "Soft, dark Kimia dates in a 500 g box.", "dates"],
  ["Golden Raisins", "RAI-04", 0, "kg", 380, 5, 52, 10, "Plump, seedless golden raisins.", "raisins"],
  ["Green Cardamom", "CAR-05", 1, "kg", 2850, 5, 14, 5, "Aromatic whole green cardamom pods.", "cardamom"],
  ["Tellicherry Black Pepper", "PEP-06", 1, "kg", 720, 5, 3, 10, "Bold Malabar peppercorns with a warm, citrusy aroma.", "pepper"],
  ["Kashmiri Saffron", "SAF-07", 1, "g", 320, 5, 240, 20, "Fragrant deep red saffron threads, sold by the gram.", "saffron"],
  ["Lakadong Turmeric", "TUR-08", 2, "kg", 420, 5, 46, 10, "Earthy, golden stone-ground turmeric.", "turmeric"],
  ["Byadgi Chilli Powder", "CHL-09", 2, "kg", 360, 5, 31, 10, "Mild heat and rich colour from sun-dried chillies.", "chilli"],
  ["Aged Basmati Rice", "RIC-10", 3, "bag", 1450, 5, 22, 6, "Fragrant extra-long grain basmati in a 10 kg bag.", "rice"],
  ["Darjeeling First Flush", "TEA-11", 4, "pkt", 680, 5, 9, 10, "A bright, floral whole-leaf Darjeeling tea.", "tea"],
  ["Garam Masala Blend", "MAS-12", 2, "pkt", 180, 5, 80, 20, "A warming blend of freshly ground spices.", "masala"],
].map(([name, sku, category, unit, price, tax, stock, reorder, description, image], index) => ({
  id: `item-${index + 1}`, name: String(name), sku: String(sku), category: categories[Number(category)], unit: String(unit),
  price: Number(price), tax: Number(tax), stock: Number(stock), reorder: Number(reorder),
  description: String(description), image: `/pantry/${image}.webp`, online: true,
}));
