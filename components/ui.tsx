"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";
import type { Item } from "@/lib/commerce";

const paths: Record<string, ReactNode> = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
  receipt: <><path d="M5 3v18l3-2 4 2 4-2 3 2V3l-3 2-4-2-4 2-3-2Z"/><path d="M9 10h6m-6 4h6"/></>,
  truck: <><path d="M3 5h11v11H3zm11 4h4l3 4v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></>,
  bag: <><path d="M5 7h14l2 14H3L5 7Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/></>,
  messages: <path d="M4 4h16v12H9l-5 4V4Zm4 5h8m-8 3h6"/>,
  users: <><circle cx="9" cy="8" r="3"/><path d="M2 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2m0-15a3 3 0 0 1 0 6m6 9v-2a5 5 0 0 0-4-5"/></>,
  box: <path d="m12 2 9 5v10l-9 5-9-5V7l9-5ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5v5"/>,
  export: <><path d="M5 3h10l4 4v14H5V3Zm9 0v5h5m-7 2v7m-3-3 3 3 3-3"/></>,
  register: <><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8m-4-4v4M7 8h10"/></>,
  external: <path d="M7 17 17 7M7 7h10v10"/>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  left: <path d="M20 12H5m6 6-6-6 6-6"/>,
  chevron: <path d="m9 6 6 6-6 6"/>,
  down: <path d="m6 9 6 6 6-6"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
  minus: <path d="M5 12h14"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v5m10-5v5M3 10h18"/></>,
  wallet: <><path d="M20 8V5H5a2 2 0 0 0 0 4h15v11H5a2 2 0 0 1-2-2V7m17 6h-5v3h5"/><path d="M16 14.5h.1"/></>,
  warning: <path d="M11 4 2.8 18a1 1 0 0 0 .9 1.5h16.6a1 1 0 0 0 .9-1.5L13 4a1.2 1.2 0 0 0-2 0Zm1 5v4m0 3h.01"/>,
  search: <><circle cx="10.8" cy="10.8" r="6.5"/><path d="m16 16 4.5 4.5"/></>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  cart: <><path d="M2 4h3l2.5 11h11L21 7H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></>,
  check: <path d="m4 12 5 5L20 6"/>,
  card: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h4"/></>,
  qr: <path d="M3 3h6v6H3zm12 0h6v6h-6zM3 15h6v6H3zm12 0h3v3h3v3m-6-2v2m6-6v1"/>,
  print: <><path d="M6 8V3h12v5M6 17H3V9h18v8h-3"/><path d="M6 14h12v7H6zm11-2h1"/></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
};

export function Icon({ name, size = 19 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.box}</svg>;
}

export function Brand({ href = "/", shop = false }: { href?: string; shop?: boolean }) {
  return <Link className={shop ? "brand shop-brand" : "brand"} href={href}>
    <Image src="/brand.svg" alt="" width={39} height={39} unoptimized />
    <span><strong>Ledger & Loom</strong><small>{shop ? "THE PANTRY SHOP" : "Commerce workspace"}</small></span>
  </Link>;
}

export function ProductImage({ item, sizes }: { item: Item; sizes?: string }) {
  return item.image ? <Image src={item.image} alt="" fill sizes={sizes || "64px"} unoptimized={item.image.startsWith("https:")} /> : <Icon name="box" size={28} />;
}

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="dialog" aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); close(); }} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className="dialog-content"><header><h2 id={titleId}>{title}</h2><button className="icon-button" aria-label="Close" onClick={close}><Icon name="close" /></button></header>{children}</section>
  </dialog>;
}

export function Search({ value, change, placeholder = "Search…", onEnter }: {
  value: string; change: (value: string) => void; placeholder?: string; onEnter?: () => void;
}) {
  return <label className="search"><Icon name="search" size={18} /><input type="search" aria-label={placeholder} placeholder={placeholder} value={value}
    onChange={(event) => change(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && onEnter) { event.preventDefault(); onEnter(); } }} /></label>;
}

export function Status({ children }: { children: string }) {
  return <span className={`status status-${children.toLowerCase().replaceAll(" ", "-")}`}>{children}</span>;
}

export async function send<T>(action: string, values: object = {}): Promise<T> {
  const result = await fetch("/api/commerce", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...values }) });
  const payload = await result.json();
  if (!result.ok) throw new Error(payload.error || "Something went wrong.");
  return payload;
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}
