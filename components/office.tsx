"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { amounts, categories, currency, dayKey, displayDate, kindLabel, payments, units } from "@/lib/commerce";
import type { Customer, Entry, Item, Kind, Snapshot } from "@/lib/commerce";
import { Brand, errorText, Icon, Modal, ProductImage, Search, send, Status } from "./ui";
import { exportSales } from "@/lib/exports";

const nav = [
  { group: "WORKSPACE", links: [{ key: "", title: "Overview", icon: "grid" }] },
  { group: "TRANSACTIONS", links: [
    { key: "sales", title: "Sales invoices", icon: "receipt" }, { key: "orders", title: "Online orders", icon: "bag" },
    { key: "challans", title: "Delivery challans", icon: "truck" }, { key: "enquiries", title: "Enquiries", icon: "messages" },
  ] },
  { group: "MANAGE", links: [
    { key: "customers", title: "Customers", icon: "users" }, { key: "items", title: "Inventory", icon: "box" },
    { key: "tally", title: "Tally export", icon: "export" },
  ] },
];
const transactionKind: Record<string, Kind> = { sales: "invoice", orders: "order", challans: "challan", enquiries: "enquiry" };
const transitions: Record<string, Record<string, string[]>> = {
  invoice: { Unpaid: ["Paid"] },
  order: { New: ["Confirmed", "Cancelled"], Confirmed: ["Dispatched", "Cancelled"], Dispatched: ["Delivered"] },
  challan: { Draft: ["Dispatched", "Cancelled"], Dispatched: ["Cancelled"] },
  enquiry: { New: ["Quoted", "Closed"], Quoted: ["Closed"] },
};
const statusVerb: Record<string, string> = { Paid: "Mark as paid", Dispatched: "Mark dispatched", Delivered: "Mark delivered", Confirmed: "Confirm order", Cancelled: "Cancel transaction", Quoted: "Mark quoted", Closed: "Close enquiry" };
const subtitles: Record<string, string> = {
  sales: "View bills and track outstanding payments.", orders: "Manage orders from your online shop.",
  challans: "Track deliveries and turn dispatched challans into invoices.", enquiries: "Follow up on wholesale requests from the shop.",
  customers: "Manage customer details and outstanding balances.", items: "Manage products, stock levels, and shop availability.",
  tally: "Download sales vouchers and transaction records for accounting.",
};

function DateLabel({ today }: { today: string }) {
  return <span className="button date-chip"><Icon name="calendar" size={16} />{displayDate(today, { weekday: "short" })}</span>;
}

export default function Office({ data, section, today, signedIn }: { data: Snapshot; section: string; today: string; signedIn: boolean }) {
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [selected, setSelected] = useState("");
  const [editor, setEditor] = useState<Item | Customer | "new" | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = nav.flatMap((group) => group.links).find((item) => item.key === section)?.title || "Overview";
  const pendingOrders = data.entries.filter((entry) => entry.kind === "order" && ["New", "Confirmed"].includes(entry.status)).length;
  const outstanding = data.entries.filter((entry) => entry.kind === "invoice" && entry.status === "Unpaid");
  const pendingChallans = data.entries.filter((entry) => entry.kind === "challan" && entry.status === "Dispatched").length;
  const pendingEnquiries = data.entries.filter((entry) => entry.kind === "enquiry" && entry.status === "New").length;
  const badges: Record<string, number> = { orders: pendingOrders, challans: pendingChallans, enquiries: pendingEnquiries };
  const active = data.entries.find((entry) => entry.id === selected);
  const lower = query.trim().toLowerCase();
  const match = (...values: string[]) => values.some((value) => value.toLowerCase().includes(lower));

  async function run(action: string, payload: object, message: string, after?: () => void) {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await send(action, payload);
      after?.();
      setFeedback(message);
      router.refresh();
    } catch (error) { setError(errorText(error)); router.refresh(); }
    finally { setBusy(false); }
  }

  const kind = transactionKind[section];
  const transactions = kind ? data.entries.filter((entry) => entry.kind === kind) : [];
  const statuses = Array.from(new Set(transactions.map((entry) => entry.status)));
  const filtered = transactions.filter((entry) => (filter === "All" || entry.status === filter) && match(entry.customer, entry.id, entry.status));

  return <div className="workspace">
    {drawer && <button aria-label="Close navigation" className="mobile-scrim" onClick={() => setDrawer(false)} />}
    <aside className={`sidebar ${drawer ? "sidebar-open" : ""}`}>
      <Brand />
      <div className="side-action"><Link className="button primary register-link" href="/pos"><Icon name="register" size={18} /> POS counter <Icon name="external" size={15} /></Link></div>
      <nav aria-label="Back office">
        {nav.map(({ group, links }) => <section key={group}><p>{group}</p>{links.map((link) => <Link key={link.key} href={link.key ? "/office/" + link.key : "/office"} className={section === link.key ? "side-link selected" : "side-link"} aria-current={section === link.key ? "page" : undefined}>
          <Icon name={link.icon} size={18} /><span>{link.title}</span>{badges[link.key] > 0 && <b>{badges[link.key]}</b>}
        </Link>)}</section>)}
      </nav>
      <div className="side-bottom"><Link href="/shop" className="side-link"><Icon name="bag" /><span>View online shop</span><Icon name="external" size={15} /></Link>
        <div className="side-user"><span className="avatar">SA</span><div><b>Store admin</b><small>Back office</small></div>
          {signedIn && <button className="text-button" onClick={async () => { await send("logout"); window.location.reload(); }}>Sign out</button>}
        </div>
      </div>
    </aside>

    <main className="office-main">
      <header className="topbar"><div className="crumb"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setDrawer(true)}><Icon name="menu" /></button><span>Back office</span><Icon name="chevron" size={14} /><strong>{title}</strong></div>
        <Link className="button top-shop" href="/shop"><Icon name="bag" size={16} /> <span>Online shop</span><Icon name="external" size={14} /></Link>
      </header>
      <div className="office-content">
        <header className="page-heading"><div><h1>{section ? title : "Day book"}</h1><p>{section ? subtitles[section] : "A snapshot of sales, orders, and inventory across your business."}</p></div>
          <div className="heading-actions">
            {!section && <DateLabel today={today} />}
            {(!section || section === "sales") && <Link className="button primary" href="/pos"><Icon name="plus" size={17} /> New bill</Link>}
            {section === "challans" && <Link className="button primary" href="/pos?mode=challan"><Icon name="plus" size={17} /> New challan</Link>}
            {(section === "items" || section === "customers") && <button className="button primary" onClick={() => { setEditor("new"); setError(""); }}><Icon name="plus" size={17} /> {section === "items" ? "Add item" : "Add customer"}</button>}
          </div>
        </header>
        {feedback && <p role="status" className="notice">{feedback}</p>}
        {!section && <Overview data={data} today={today} outstanding={outstanding} pendingChallans={pendingChallans} pendingOrders={pendingOrders} select={setSelected} />}
        {kind && <section className="panel data-panel"><div className="table-tools"><Search value={query} change={setQuery} placeholder="Search by reference or customer" />
          <select aria-label="Filter by status" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="All">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select></div>
          <Transactions entries={filtered} select={setSelected} /></section>}
        {section === "items" && <section className="panel data-panel"><div className="table-tools"><Search value={query} change={setQuery} placeholder="Search name or SKU" />
          <select aria-label="Filter inventory" value={filter} onChange={(event) => setFilter(event.target.value)}><option>All</option><option>Low stock</option><option>Online</option><option>Hidden</option></select></div>
          <Table headers={["Product", "SKU", "Category", "Stock", "Price excl. GST", "Shop", ""]}>
            {data.items.filter((item) => match(item.name, item.sku, item.category) && (filter === "All" || (filter === "Low stock" ? item.stock <= item.reorder : item.online === (filter === "Online")))).map((item) =>
              <tr key={item.id}><td><div className="table-product"><span className="thumb"><ProductImage item={item} /></span><strong>{item.name}</strong></div></td><td>{item.sku}</td><td>{item.category}</td><td><span className={item.stock <= item.reorder ? "low-text" : ""}>{item.stock} {item.unit}</span></td><td>{currency(item.price, 2)}</td><td><Status>{item.online ? "Online" : "Hidden"}</Status></td>
                <td><button className="text-button" onClick={() => { setError(""); setEditor(item); }}>Edit</button></td></tr>)}
          </Table></section>}
        {section === "customers" && <section className="panel data-panel"><div className="table-tools"><Search value={query} change={setQuery} placeholder="Search name, phone or GSTIN" /></div>
          <Table headers={["Customer", "Phone", "GSTIN", "Address", "Outstanding", ""]}>
            {data.customers.filter((customer) => match(customer.name, customer.phone, customer.gstin)).map((customer) => <tr key={customer.id}>
              <td><strong>{customer.name}</strong></td><td>{customer.phone || "—"}</td><td>{customer.gstin || "—"}</td><td>{customer.address || "—"}</td><td>{currency(outstanding.filter((entry) => entry.customerId === customer.id).reduce((sum, entry) => sum + entry.total, 0))}</td>
              <td><button className="text-button" onClick={() => { setError(""); setEditor(customer); }}>Edit</button></td></tr>)}
          </Table></section>}
        {section === "tally" && <ExportPanel entries={data.entries.filter((entry) => entry.kind === "invoice")} today={today} />}
      </div>
    </main>
    {active && <EntryModal entry={active} busy={busy} error={error} close={() => { setSelected(""); setError(""); }} run={run} />}
    {editor && <RecordEditor kind={section === "items" ? "item" : "customer"} record={editor} busy={busy} error={error} close={() => setEditor(null)} save={(payload) => run(section === "items" ? "item" : "customer", payload, "Changes saved.", () => setEditor(null))} />}
  </div>;
}

function Overview({ data, today, outstanding, pendingOrders, pendingChallans, select }: {
  data: Snapshot; today: string; outstanding: Entry[]; pendingOrders: number; pendingChallans: number; select: (id: string) => void;
}) {
  const invoices = data.entries.filter((entry) => entry.kind === "invoice");
  const current = invoices.filter((entry) => dayKey(entry.date) === dayKey(today));
  const low = data.items.filter((item) => item.stock <= item.reorder);
  const metrics = [
    { icon: "receipt", tone: "purple", title: "Today’s sales", value: currency(current.reduce((sum, entry) => sum + entry.total, 0)), note: `${current.length} bills today`, href: "sales" },
    { icon: "wallet", tone: "green", title: "Receivables", value: currency(outstanding.reduce((sum, entry) => sum + entry.total, 0)), note: `${outstanding.length} unpaid invoices`, href: "customers" },
    { icon: "truck", tone: "orange", title: "Pending challans", value: pendingChallans, note: "Dispatched, awaiting billing", href: "challans" },
    { icon: "bag", tone: "blue", title: "Online orders", value: pendingOrders, note: "New or confirmed orders", href: "orders" },
  ];
  return <>
    <section className="metrics" aria-label="Business summary">{metrics.map((metric) => <Link key={metric.title} className="panel metric" href={"/office/" + metric.href}>
      <div className="metric-top"><span className={`metric-icon ${metric.tone}`}><Icon name={metric.icon} size={19} /></span><Icon name="external" size={16} /></div>
      <span className="metric-name">{metric.title}</span><strong>{metric.value}</strong><small>{metric.note}</small>
    </Link>)}</section>
    <div className="overview-grid">
      <SalesChart invoices={invoices} today={today} />
      <section className="panel low-panel"><header className="panel-header"><div><h2>Low stock</h2><p>Products at or below reorder level</p></div><span className="metric-icon orange"><Icon name="warning" size={18} /></span></header>
        {low.length ? <ul className="stock-list">{low.slice(0, 4).map((item) => <li key={item.id}><span className="thumb"><ProductImage item={item} /></span><div><strong>{item.name}</strong><small>Reorder at {item.reorder} {item.unit}</small></div><span className="stock-pill">{item.stock} {item.unit} left</span></li>)}</ul> : <p className="empty-state">All products are above their reorder level.</p>}
        <Link className="panel-foot text-button" href="/office/items">View inventory <Icon name="arrow" size={16}/></Link>
      </section>
    </div>
    <section className="panel recent"><header className="panel-header"><div><h2>Recent activity</h2><p>Latest entries from your counter and online shop</p></div>
      <Link href="/office/sales" className="button view-all">View invoices <Icon name="arrow" size={15} /></Link></header>
      <Transactions entries={data.entries.slice(0, 7)} select={select} />
    </section>
  </>;
}

function SalesChart({ invoices, today }: { invoices: Entry[]; today: string }) {
  const [windowSize, setWindowSize] = useState(7);
  const [hovered, setHovered] = useState<number | null>(null);
  const days = Array.from({ length: windowSize }, (_, index) => {
    const date = new Date(dayKey(today) + "T12:00:00+05:30");
    date.setUTCDate(date.getUTCDate() + index - windowSize + 1);
    const total = invoices.filter((entry) => dayKey(entry.date) === dayKey(date)).reduce((sum, entry) => sum + entry.total, 0);
    return { day: displayDate(date, { weekday: "short", day: undefined, month: undefined, year: undefined }), date, total };
  });
  const peak = Math.max(...days.map((record) => record.total), 1000);
  const step = Math.ceil(peak / 4000) * 1000;
  const max = step * 4;
  return <section className="panel chart-panel"><header className="panel-header"><div><h2>Sales overview</h2><p>Daily sales revenue</p></div>
    <select aria-label="Sales period" value={windowSize} onChange={(event) => { setWindowSize(Number(event.target.value)); setHovered(null); }}><option value={7}>Last 7 days</option><option value={14}>Last 14 days</option></select>
  </header>
    <strong className="chart-total">{currency(days.reduce((sum, record) => sum + record.total, 0))}</strong>
    <div className="chart" role="group" aria-label="Daily sales chart">
      <div className="chart-axis">{[4, 3, 2, 1, 0].map((value) => <span key={value}>{value ? `₹${value * step / 1000}k` : "₹0"}</span>)}</div>
      <div className="chart-columns">{days.map((record, index) => <div key={record.date.toISOString()} className="chart-column">
        <button type="button" aria-label={`${displayDate(record.date)}: ${currency(record.total, 2)}`} aria-pressed={hovered === index} onClick={() => setHovered(hovered === index ? null : index)}
          className={index === days.length - 1 ? "bar latest" : "bar"} style={{ height: `${Math.max(1, record.total / max * 100)}%` }}>
          <span className={hovered === index ? "bar-value visible" : "bar-value"}>{currency(record.total)}</span>
        </button><span className="chart-label">{windowSize === 7 ? record.day : record.date.getUTCDate()}</span>
      </div>)}</div>
    </div>
  </section>;
}

function Table({ headers, children }: { headers: string[]; children: ReactNode[] }) {
  return <div className="table-scroll"><table><thead><tr>{headers.map((header) => <th key={header} scope="col">{header}</th>)}</tr></thead>
    <tbody>{children.length ? children : <tr><td colSpan={headers.length} className="empty-state">No records found.</td></tr>}</tbody></table></div>;
}

function Transactions({ entries, select }: { entries: Entry[]; select: (id: string) => void }) {
  const icons = { invoice: "receipt", order: "bag", challan: "truck", enquiry: "messages" };
  const colors = { invoice: "purple", order: "blue", challan: "orange", enquiry: "green" };
  return <Table headers={["Reference", "Customer", "Date", "Status", "Amount", ""]}>
    {entries.map((entry) => <tr key={entry.id}><td><div className="reference"><span className={`row-icon ${colors[entry.kind]}`}><Icon name={icons[entry.kind]} size={16} /></span><div><strong>{entry.id}</strong><small>{kindLabel[entry.kind]}</small></div></div></td>
      <td>{entry.customer}</td><td>{displayDate(entry.date, { year: undefined })}</td><td><Status>{entry.status}</Status></td><td className="table-amount">{entry.kind === "enquiry" ? "—" : currency(entry.total, entry.kind === "order" ? 2 : 0)}</td>
      <td><button className="icon-button" aria-label={`View ${entry.id}`} onClick={() => select(entry.id)}><Icon name="chevron" size={16} /></button></td></tr>)}
  </Table>;
}

export function EntryModal({ entry, close, busy = false, error, run }: { entry: Entry; close: () => void; busy?: boolean; error?: string; run?: (action: string, values: object, message: string, after?: () => void) => void }) {
  const [method, setMethod] = useState("Credit");
  const options = (transitions[entry.kind]?.[entry.status] || []).filter((status) => !entry.invoiceId || status === "Delivered");
  const convertible = !entry.invoiceId && (entry.kind === "challan" && entry.status === "Dispatched" || entry.kind === "order" && ["Dispatched", "Delivered"].includes(entry.status));
  const totals = amounts(entry.lines, entry.delivery, entry.kind === "invoice");
  return <Modal title={`${kindLabel[entry.kind]} · ${entry.id}`} close={close}><div className="entry-detail print-target">
    <div className="entry-header"><div><h3>{entry.customer}</h3><p>{displayDate(entry.date)}{entry.method && " · " + entry.method}</p>{entry.phone && <p>{entry.phone}</p>}{entry.address && <p>{entry.address}</p>}{entry.gstin && <p>GSTIN {entry.gstin}</p>}</div><Status>{entry.status}</Status></div>
    {entry.note && <p className="entry-note">{entry.note}</p>}
    {entry.invoiceId && <p>Invoice {entry.invoiceId}</p>}
    {!!entry.lines.length && <><Table headers={["Item", "Quantity", "Price", "GST", "Amount"]}>{entry.lines.map((line) =>
      <tr key={line.itemId}><td>{line.name}</td><td>{line.quantity} {line.unit}</td><td>{currency(line.price, 2)}</td><td>{line.tax}%</td><td>{currency(amounts([line]).total, 2)}</td></tr>)}</Table>
      <dl className="summary"><div><dt>Taxable subtotal</dt><dd>{currency(totals.subtotal, 2)}</dd></div><div><dt>GST</dt><dd>{currency(totals.tax, 2)}</dd></div>
      {!!entry.delivery && <div><dt>Delivery</dt><dd>{currency(entry.delivery, 2)}</dd></div>}{!!totals.adjustment && <div><dt>Round off</dt><dd>{currency(totals.adjustment, 2)}</dd></div>}
      <div className="summary-total"><dt>Total</dt><dd>{currency(entry.total, 2)}</dd></div>
      {entry.received !== undefined && <><div><dt>Cash received</dt><dd>{currency(entry.received, 2)}</dd></div><div><dt>Change</dt><dd>{currency(entry.received - entry.total, 2)}</dd></div></>}</dl></>}
  </div>
  {error && <p className="error" role="alert">{error}</p>}
  <div className="modal-actions">{(entry.kind === "invoice" || entry.kind === "challan") && <button className="button" onClick={() => window.print()}><Icon name="print" size={16}/> Print</button>}
    {run && options.map((status) => <button key={status} disabled={busy} className="button" onClick={() => run("status", { id: entry.id, status }, "Status updated.")}>{statusVerb[status]}</button>)}
    {run && convertible && <><select aria-label="Invoice payment method" value={method} onChange={(event) => setMethod(event.target.value)}>{payments.map((option) => <option key={option}>{option}</option>)}</select>
      <button className="button primary" disabled={busy} onClick={() => run("convert", { id: entry.id, method }, "Invoice created.", close)}>Create invoice</button></>}
  </div></Modal>;
}

export function RecordEditor({ kind, record, busy, error, close, save }: { kind: "item" | "customer"; record: Item | Customer | "new"; busy: boolean; error: string; close: () => void; save: (values: object) => void }) {
  const existing = record === "new" ? undefined : record;
  const item = existing && "sku" in existing ? existing : undefined;
  const customer = existing && "phone" in existing ? existing : undefined;
  const [unit, setUnit] = useState(item?.unit || "kg");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form);
    if (kind === "customer") save({ ...values, id: customer?.id });
    else save({ ...values, id: item?.id, baseStock: item?.stock, stock: Number(values.stock), price: Number(values.price), tax: Number(values.tax), reorder: Number(values.reorder), online: values.online === "on" });
  }
  return <Modal title={`${existing ? "Edit" : "Add"} ${kind}`} close={close}><form className="form" onSubmit={submit}>
    <label>Name<input name="name" defaultValue={existing?.name} required maxLength={180} /></label>
    {kind === "customer" ? <><div className="fields"><label>Phone<input name="phone" type="tel" defaultValue={customer?.phone} maxLength={30} /></label><label>GSTIN<input name="gstin" defaultValue={customer?.gstin} maxLength={20} /></label></div>
      <label>Address<textarea name="address" defaultValue={customer?.address} maxLength={500} /></label></> :
      <><div className="fields"><label>SKU<input name="sku" defaultValue={item?.sku} required maxLength={50} /></label><label>Category<select name="category" defaultValue={item?.category || categories[0]}>{categories.map((value) => <option key={value}>{value}</option>)}</select></label></div>
        <div className="fields"><label>Unit<select name="unit" value={unit} onChange={(event) => setUnit(event.target.value)}>{units.map((value) => <option key={value}>{value}</option>)}</select></label><label>Price excluding GST<input name="price" type="number" min="0" max="1000000" step="0.01" defaultValue={item?.price ?? 0} required /></label></div>
        <div className="fields fields-three"><label>GST %<input name="tax" type="number" min="0" max="100" step="0.01" defaultValue={item?.tax ?? 5} required /></label><label>Stock<input name="stock" type="number" min="0" step={unit === "kg" ? "0.001" : "1"} defaultValue={item?.stock ?? 0} required /></label><label>Reorder level<input name="reorder" type="number" min="0" step={unit === "kg" ? "0.001" : "1"} defaultValue={item?.reorder ?? 0} required /></label></div>
        <label>Shop description<textarea name="description" defaultValue={item?.description} maxLength={500} /></label>
        <label>Image URL (optional)<input name="imageUrl" type="url" defaultValue={item?.image.startsWith("https:") ? item.image : ""} maxLength={1000} placeholder="https://…" /></label>
        <label className="checkbox"><input type="checkbox" name="online" defaultChecked={item?.online ?? true} /> List in online shop</label></>}
    {error && <p className="error" role="alert">{error}</p>}
    <button className="button primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
  </form></Modal>;
}

function ExportPanel({ entries, today }: { entries: Entry[]; today: string }) {
  const [end, setEnd] = useState(dayKey(today));
  const [start, setStart] = useState(dayKey(today).slice(0, 8) + "01");
  const filtered = entries.filter((entry) => dayKey(entry.date) >= start && dayKey(entry.date) <= end);
  const valid = Boolean(start && end && start <= end);
  return <section className="panel export-panel"><h2>Sales vouchers</h2>
    <p>Choose a date range for your accounting export. For XML import, create the matching party and sales ledgers in your Tally company first.</p>
    <div className="form"><div className="fields"><label>From<input type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label><label>Through<input type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></label></div>
      <p>{valid ? `${filtered.length} matching invoices · ${currency(filtered.reduce((sum, entry) => sum + entry.total, 0))}` : "Choose a valid date range."}</p>
      <div className="modal-actions"><button className="button primary" disabled={!valid || !filtered.length} onClick={() => exportSales(filtered, "xml")}><Icon name="export" /> Download Tally XML</button>
        <button className="button" disabled={!valid || !filtered.length} onClick={() => exportSales(filtered, "csv")}>Download CSV</button></div></div>
  </section>;
}
