import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import Shop from "@/components/shop";
import { catalog } from "@/lib/database";

export const metadata = { title: "The Pantry Shop" };

type Props = { params: Promise<{ section?: string[] }>; searchParams: Promise<{ item?: string }> };
async function Content({ params, searchParams }: Props) {
  await connection();
  const [{ section = [] }, { item }] = await Promise.all([params, searchParams]);
  if (section.length > 1 || (section[0] && !["cart", "enquiry"].includes(section[0]))) notFound();
  return <Shop key={section[0] || "shop"} items={await catalog()} section={section[0] || ""} itemId={typeof item === "string" ? item : ""} />;
}

export default function ShopPage(props: Props) {
  return <Suspense fallback={<main className="loading">Loading shop…</main>}><Content {...props} /></Suspense>;
}
