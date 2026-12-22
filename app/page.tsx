import { Suspense } from "react";
import { OfficeScreen, WorkspaceFallback } from "@/components/screens";

export default function Home() {
  return <Suspense fallback={<WorkspaceFallback />}><OfficeScreen section="" /></Suspense>;
}
