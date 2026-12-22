"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";
import { amounts, categories, currency, getLines, quantize, quantityStep, shippingFee, webPayments } from "@/lib/commerce";
import type { Item, Selection } from "@/lib/commerce";
import { Brand, errorText, Icon, ProductImage, Search, send } from "./ui";
import { Quantity } from "./counter";

const cartKey = "ledger-pantry-cart";
const emptyCart = "{}";
const readCart = () => { try { return localStorage.getItem(cartKey) || emptyCart; } catch { return emptyCart; } };
function subscribe(listener: () => void) {
  window.addEventListener(cartKey, listener);
  window.addEventListener("storage", listener);
  return () => { window.removeEventListener(cartKey, listener); window.removeEventListener("storage", listener); };
}
function parseCart(raw: string): Selection {
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([, amount]) => typeof amount === "number" && Number.isFinite(amount) && amount > 0)) as Selection;
  } catch { return {}; }
}
function updateCart(value: Selection) {
  localStorage.setItem(cartKey, JSON.stringify(value));
  window.dispatchEvent(new Event(cartKey));
}

export default function Shop({ items, section, itemId }: { items: Item[]; section: string; itemId: string }) {
  const router = useRouter();
  const cart = parseCart(useSyncExternalStore(subscribe, readCart, () => emptyCart));
  const [category, setCategory] = useState("All products");
  const [query, setQuery] = useState("");
  const [quantities, setQuantities] = useState<Selection>({});
  const [cartToast, setCartToast] = useState<{ product: string; id: number } | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [requestId, setRequestId] = useState("");
  const [complete, setComplete] = useState<{ id: string; total: number }>();
  const lines = getLines(cart, items);
  const shown = items.filter((item) => (category === "All products" || category === item.category) &&
    [item.name, item.description, item.sku].some((text) => text.toLowerCase().includes(query.trim().toLowerCase())));
  const delivery = shippingFee(amounts(lines).total);
  const total = amounts(lines, delivery);
  const chosen = items.find((item) => item.id === itemId);

  useEffect(() => {
    if (!cartToast) return;
    const timeout = window.setTimeout(() => setCartToast(null), 2500);
    return () => window.clearTimeout(timeout);
  }, [cartToast]);

  function changeCart(item: Item, value: number) {
    if (value > item.stock) {
      setError(`Only ${item.stock} ${item.unit} of ${item.name} available.`);
      return false;
    }
    const next = parseCart(readCart());
    if (value > 0) next[item.id] = value;
    else delete next[item.id];
    try {
      updateCart(next);
      setError("");
      return true;
    } catch {
      setError("Your browser could not save the cart.");
      return false;
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const key = requestId || crypto.randomUUID();
    setRequestId(key);
    setPending(true);
    setError("");
    try {
      const checkout = section === "cart";
      const result = await send<{ id: string; total: number }>(checkout ? "checkout" : "enquiry", { ...fields, requestId: key,
        lines: Object.fromEntries(lines.map((line) => [line.itemId, line.quantity])) });
      setComplete(result);
      if (checkout) {
        try { updateCart({}); }
        catch { setError("Your order was saved. Your browser could not clear the cart."); }
      }
    } catch (error) { setError(errorText(error)); router.refresh(); }
    finally { setPending(false); }
  }

  return <div className="shop">
    <header className="shop-top"><div className="shop-wrap"><Brand href="/shop" shop /><nav aria-label="Shop">
      <Link href="/shop/enquiry" className="button"><Icon name="messages" size={17} /> <span>Bulk enquiry</span></Link>
      <Link href="/shop/cart" className="button shop-primary"><Icon name="cart" size={17} /> Cart{lines.length > 0 && <b>{lines.length}</b>}</Link>
    </nav></div></header>
    {!section && <main>
      <section className="shop-hero"><Image className="hero-photo" src="/pantry/hero.webp" alt="" fill sizes="100vw" priority />
        <div className="shop-wrap hero-inner"><div><p className="shop-kicker">THE PANTRY SHOP</p><h1>Good things<br />for your pantry.</h1><p>Shop dry fruits, fragrant spices, and everyday staples by weight or by pack.</p>
          <a href="#products" className="button shop-cta">Browse products <Icon name="arrow" size={18} /></a></div></div></section>
      <div className="shop-benefits"><div className="shop-wrap"><span><Icon name="truck" /> Free delivery on orders of ₹2,000 or more</span><Link href="/shop/enquiry"><Icon name="messages" /> Wholesale enquiries <Icon name="arrow" size={15} /></Link></div></div>
      <section id="products" className="shop-wrap shop-catalog"><div className="shop-section-title"><div><h2>Shop the pantry</h2><p>{shown.length} {shown.length === 1 ? "product" : "products"}</p></div><Search value={query} change={setQuery} placeholder="Search products…" /></div>
        <div className="chips">{["All products", ...categories].map((name) => <button key={name} className={category === name ? "chip current" : "chip"} onClick={() => setCategory(name)}>{name}</button>)}</div>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="shop-toast-region" role="status" aria-atomic="true">
          {cartToast && <div key={cartToast.id} className="shop-toast">
            <Icon name="check" size={20} />
            <div><strong>Added to cart</strong><span>{cartToast.product}</span></div>
          </div>}
        </div>
        <div className="shop-products">{shown.map((item) => {
          const step = quantityStep(item.unit);
          const qty = quantities[item.id] || step;
          return <article className="shop-card" key={item.id}><div className="shop-card-image"><ProductImage item={item} sizes="(max-width: 600px) 90vw, (max-width: 900px) 45vw, 370px"/>
            <span>{item.category}</span>{!!cart[item.id] && <span className="in-cart">{cart[item.id]} {item.unit} in cart</span>}</div>
            <div className="shop-card-body"><h3>{item.name}</h3><p>{item.description || item.category}</p>
              <div className="shop-price"><strong>{currency(item.price * (1 + item.tax / 100), 2)}</strong><span> / {item.unit} · incl. GST</span></div>
              {item.stock > 0 && item.stock <= item.reorder && <small className="low-text">Only {item.stock} {item.unit} left</small>}
              <div className="shop-card-actions"><Quantity value={qty} label={item.name} step={step} min={step} max={item.stock} change={(value) => setQuantities((current) => ({ ...current, [item.id]: value }))} />
                <button className="button shop-primary" type="button" disabled={item.stock < step} onClick={() => {
                  const value = quantize((parseCart(readCart())[item.id] || 0) + qty);
                  if (changeCart(item, value)) {
                    setCartToast((current) => ({ product: item.name, id: (current?.id ?? 0) + 1 }));
                  }
                }}><Icon name="plus" size={16}/>{item.stock < step ? "Out of stock" : "Add to cart"}</button></div>
              <Link className="shop-enquiry-link" href={`/shop/enquiry?item=${item.id}`}>Buying in bulk? Send an enquiry <Icon name="arrow" size={14} /></Link>
            </div></article>;
        })}</div>{!shown.length && <p className="empty-state">No products match your search.</p>}
      </section>
    </main>}
    {!!section && <main className="shop-wrap shop-flow">
      <Link href="/shop" className="back-link"><Icon name="left" size={16} /> Back to the shop</Link>
      <h1>{complete ? section === "cart" ? "Order received" : "Enquiry received" : section === "cart" ? "Your cart" : "Bulk enquiry"}</h1>
      {complete ? <div className="panel success-card"><span className="metric-icon green"><Icon name="check" /></span><h2>{complete.id}</h2>
        <p>{section === "cart" ? `Your order is in. Total due on delivery: ${currency(complete.total, 2)}.` : "Your request is with our shop team."}</p>
        {error && <p role="status" className="notice">{error}</p>}<Link href="/shop" className="button shop-primary">Continue shopping</Link>
      </div> :
        section === "enquiry" ? <div className="panel checkout-card"><p>Tell us what you need and how to reach you.</p>
          <form className="form" onSubmit={submit}><label>Contact name or business<input name="name" autoComplete="name" required maxLength={180} /></label>
            <label>Phone<input name="phone" type="tel" autoComplete="tel" required maxLength={30} /></label>
            <label>Items and quantities<textarea name="note" rows={5} defaultValue={chosen ? `${chosen.name} — ` : ""} required maxLength={2500} /></label>
            {error && <p className="error" role="alert">{error}</p>}<button className="button shop-primary" disabled={pending}>{pending ? "Sending…" : "Send enquiry"}</button></form></div> :
        lines.length ? <div className="checkout-layout"><section className="panel checkout-card"><h2>Order items</h2>
          {lines.map((line) => {
            const item = items.find((product) => product.id === line.itemId)!;
            return <div className="cart-row" key={item.id}><span className="thumb"><ProductImage item={item} /></span><div><strong>{item.name}</strong><small>{currency(amounts([line]).total, 2)}</small>
              {line.quantity > item.stock && <small className="low-text">Available: {item.stock} {item.unit}</small>}</div>
              <Quantity value={line.quantity} step={quantityStep(item.unit)} label={item.name} max={item.stock} change={(value) => {
                if (value > item.stock && value < line.quantity) {
                  const adjusted = Math.floor(item.stock / quantityStep(item.unit)) * quantityStep(item.unit);
                  changeCart(item, adjusted);
                } else changeCart(item, value);
              }} /><button className="icon-button" aria-label={`Remove ${item.name}`} onClick={() => changeCart(item, 0)}><Icon name="close" size={16} /></button></div>;
          })}
          <dl className="summary"><div><dt>Subtotal</dt><dd>{currency(total.subtotal, 2)}</dd></div><div><dt>GST</dt><dd>{currency(total.tax, 2)}</dd></div>
            <div><dt>Delivery</dt><dd>{delivery ? currency(delivery, 2) : "Free"}</dd></div><div className="summary-total"><dt>Total</dt><dd>{currency(total.total, 2)}</dd></div></dl>
        </section><section className="panel checkout-card"><h2>Delivery details</h2><form className="form" onSubmit={submit}>
          <label>Full name<input name="name" autoComplete="name" required maxLength={180} /></label>
          <label>Phone<input name="phone" type="tel" autoComplete="tel" required maxLength={30} /></label>
          <label>Delivery address<textarea name="address" autoComplete="street-address" required maxLength={500} /></label>
          <label>Payment method<select name="method">{webPayments.map((option) => <option key={option}>{option}</option>)}</select></label>
          <label>Order note (optional)<input name="note" maxLength={500} /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="button shop-primary" disabled={pending || lines.some((line) => line.quantity > (items.find((item) => item.id === line.itemId)?.stock ?? 0))}>{pending ? "Placing order…" : "Place order"}</button></form>
        </section></div> : <div className="panel success-card"><span className="metric-icon green"><Icon name="cart" /></span><h2>Your cart is empty</h2><Link href="/shop" className="button shop-primary">Browse products</Link></div>}
    </main>}
    <footer className="shop-footer"><div className="shop-wrap"><Brand href="/shop" shop /><Link href="/shop/enquiry">Bulk enquiries</Link><Link href="/office">Staff workspace <Icon name="external" size={15} /></Link></div></footer>
  </div>;
}
