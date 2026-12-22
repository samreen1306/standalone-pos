"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { amounts, categories, currency, getLines, payments, quantize, quantityStep } from "@/lib/commerce";
import type { Customer, Entry, Item, Selection, Snapshot } from "@/lib/commerce";
import { Brand, errorText, Icon, ProductImage, Search, send } from "./ui";
import { EntryModal, RecordEditor } from "./office";

export function Quantity({ value, change, label, step = 1, max = Infinity, min = 0, editable = false }: {
  value: number; change: (quantity: number) => void; label: string; step?: number; max?: number; min?: number; editable?: boolean;
}) {
  return <div className="quantity">
    <button type="button" aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => change(quantize(Math.max(min, value - step)))}><Icon name="minus" size={14} /></button>
    {editable ? <input type="number" aria-label={`${label} quantity`} min={min} max={max} step={step} key={value} defaultValue={value}
      onBlur={(event) => { const next = event.currentTarget.valueAsNumber; if (Number.isFinite(next) && next >= min && next <= max && event.currentTarget.validity.valid) change(next); event.currentTarget.value = String(Number.isFinite(next) && event.currentTarget.validity.valid ? next : value); }}
      onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} /> : <span>{value}</span>}
    <button type="button" aria-label={`Increase ${label}`} disabled={quantize(value + step) > max} onClick={() => change(quantize(value + step))}><Icon name="plus" size={14} /></button>
  </div>;
}

export default function Counter({ data, challan }: { data: Snapshot; challan: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All products");
  const [selection, setSelection] = useState<Selection>({});
  const [customer, setCustomer] = useState("");
  const [method, setMethod] = useState("Cash");
  const [cash, setCash] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [customerError, setCustomerError] = useState("");
  const [requestId, setRequestId] = useState("");
  const [receipt, setReceipt] = useState<Entry | null>(null);
  const [addCustomer, setAddCustomer] = useState(false);
  const [added, setAdded] = useState<Customer[]>([]);
  const found = data.items.filter((item) => (category === "All products" || item.category === category) &&
    (item.name.toLowerCase().includes(query.trim().toLowerCase()) || item.sku.toLowerCase().includes(query.trim().toLowerCase())));
  const lines = getLines(selection, data.items);
  const total = amounts(lines, 0, !challan);

  function quantity(item: Item, value: number) {
    setSelection((current) => {
      const next = { ...current };
      if (value > 0) next[item.id] = value;
      else delete next[item.id];
      return next;
    });
    setError("");
  }
  function add(item?: Item) {
    if (!item) return;
    const increment = item.unit === "kg" ? Math.min(1, item.stock) : 1;
    const updated = quantize((selection[item.id] || 0) + increment);
    if (updated > item.stock || updated <= 0) { setError(`Available stock for ${item.name}: ${item.stock} ${item.unit}.`); return; }
    quantity(item, updated);
  }
  async function save() {
    if (pending) return;
    const key = requestId || crypto.randomUUID();
    setRequestId(key);
    setPending(true);
    setError("");
    try {
      const entry = await send<Entry>(challan ? "challan" : "invoice", {
        requestId: key, customerId: customer, method, lines: selection, received: cash ? Number(cash) : total.total, note,
      });
      setReceipt(entry);
      setSelection({});
      setCash("");
      setNote("");
      setRequestId("");
      router.refresh();
    } catch (error) { setError(errorText(error)); router.refresh(); }
    finally { setPending(false); }
  }
  async function createCustomer(values: object) {
    setPending(true);
    try {
      const result = await send<Customer>("customer", values);
      setAdded((customers) => [...customers, result]);
      setCustomer(result.id);
      setAddCustomer(false);
      router.refresh();
    } catch (error) { setCustomerError(errorText(error)); }
    finally { setPending(false); }
  }

  const customers = [...data.customers, ...added.filter((extra) => !data.customers.some((known) => known.id === extra.id))];
  return <div className="counter">
    <header className="register-top"><Brand /><div className="register-heading"><h1>{challan ? "New delivery challan" : "POS counter"}</h1><span>Counter 1 · Store admin</span></div>
      <Link href={challan ? "/office/challans" : "/office"} className="button"><Icon name="left" size={16} /> Back office</Link></header>
    <main className="register-layout">
      <section className="register-catalog"><div className="register-intro"><h2>Product catalog</h2><p>Search or select an item to add it to the {challan ? "challan" : "bill"}.</p></div>
        <Search value={query} change={setQuery} placeholder="Scan or search by name or SKU…" onEnter={() => add(found[0])} />
        <div className="chips">{["All products", ...categories].map((name) => <button key={name} className={category === name ? "chip current" : "chip"} onClick={() => setCategory(name)}>{name}</button>)}</div>
        {found.length ? <div className="register-products">{found.map((item) => <button key={item.id} className="register-card" onClick={() => add(item)} disabled={item.stock <= 0}>
          <span className="register-image"><ProductImage item={item} sizes="(max-width: 600px) 45vw, 240px" /><span className={item.stock <= item.reorder ? "image-stock depleted" : "image-stock"}>{item.stock > 0 ? `${item.stock} ${item.unit}` : "Out of stock"}</span></span>
          <span className="register-card-body"><strong>{item.name}</strong><span>{currency(item.price)} <small>/ {item.unit}</small></span></span></button>)}</div> : <p className="empty-state">No products match your search.</p>}
      </section>
      <aside className="register-basket">
        <div className="basket-heading"><h2>{challan ? "Challan items" : "Current bill"}</h2><span className="line-count">{lines.length} {lines.length === 1 ? "item" : "items"}</span></div>
        <div className="bill-customer"><div><label htmlFor="bill-to">Bill to</label><button className="text-button" onClick={() => { setCustomerError(""); setAddCustomer(true); }}><Icon name="plus" size={15} /> New customer</button></div>
          <select id="bill-to" value={customer} onChange={(event) => setCustomer(event.target.value)}><option value="">{challan ? "Select a customer" : "Walk-in customer"}</option>{customers.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></div>
        <section className="bill-lines">{!lines.length ? <div className="basket-empty"><span><Icon name="receipt" size={30} /></span><b>{challan ? "Your challan is empty" : "Your bill is empty"}</b><p>Select a product to get started.</p></div> :
          lines.map((line) => {
            const item = data.items.find((entry) => entry.id === line.itemId)!;
            return <div className="bill-line" key={line.itemId}><div><strong>{line.name}</strong><button className="icon-button" aria-label={`Remove ${line.name}`} onClick={() => quantity(item, 0)}><Icon name="close" size={15} /></button></div>
              <div><small>{currency(line.price)} / {line.unit}</small><Quantity value={line.quantity} label={line.name} step={line.unit === "kg" ? 0.001 : quantityStep(line.unit)} max={item.stock} change={(value) => quantity(item, value)} editable />
                <b>{currency(amounts([line]).total, 2)}</b></div></div>;
          })}</section>
        <div className="bill-footer"><dl className="summary"><div><dt>Taxable subtotal</dt><dd>{currency(total.subtotal, 2)}</dd></div><div><dt>GST</dt><dd>{currency(total.tax, 2)}</dd></div>
          {!challan && <div><dt>Round off</dt><dd>{currency(total.adjustment, 2)}</dd></div>}<div className="summary-total"><dt>Total</dt><dd>{currency(total.total, challan ? 2 : 0)}</dd></div></dl>
          {!challan && <><div className="payment" aria-label="Payment method">{payments.map((name, index) => <button type="button" key={name} aria-pressed={method === name} className={method === name ? "chosen" : ""} onClick={() => setMethod(name)}><Icon name={["wallet", "qr", "card", "receipt"][index]} size={17} />{name}</button>)}</div>
          {method === "Cash" && <div className="cash-input"><label>Cash received<input aria-label="Cash received" type="number" value={cash} min="0" step="0.01" placeholder={total.total.toFixed(2)} onChange={(event) => setCash(event.target.value)} /></label><div><small>Change</small><strong>{currency(Math.max(0, (cash ? Number(cash) : total.total) - total.total), 2)}</strong></div></div>}</>}
          {challan && <label className="form">Delivery note<textarea maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></label>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="button primary save-bill" disabled={!lines.length || pending || ((challan || method === "Credit") && !customer)} onClick={save}><Icon name={challan ? "truck" : "receipt"} size={18} />{pending ? "Saving…" : challan ? "Save challan" : "Save bill"}</button>
        </div>
      </aside>
    </main>
    {receipt && <EntryModal entry={receipt} close={() => setReceipt(null)} />}
    {addCustomer && <RecordEditor kind="customer" record="new" busy={pending} error={customerError} close={() => setAddCustomer(false)} save={createCustomer} />}
  </div>;
}
