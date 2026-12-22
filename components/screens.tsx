import { Suspense } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import Office from "@/components/office";
import Counter from "@/components/counter";
import SignIn from "@/components/sign-in";
import { snapshot } from "@/lib/database";
import { sessionName, staffAllowed } from "@/lib/staff";

export function WorkspaceFallback() {
  return <main className="loading" aria-live="polite">Loading workspace…</main>;
}

export async function OfficeScreen({ section }: { section: string }) {
  await connection();
  const token = (await cookies()).get(sessionName)?.value;
  if (!(await staffAllowed(token))) return <SignIn />;
  return <Office key={section} section={section} data={await snapshot()} today={new Date().toISOString()} signedIn={Boolean(token)} />;
}

async function CounterScreen({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  await connection();
  const token = (await cookies()).get(sessionName)?.value;
  if (!(await staffAllowed(token))) return <SignIn />;
  const { mode } = await searchParams;
  return <Counter key={mode} data={await snapshot()} challan={mode === "challan"} />;
}

export function Register({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  return <Suspense fallback={<WorkspaceFallback />}><CounterScreen searchParams={searchParams} /></Suspense>;
}
