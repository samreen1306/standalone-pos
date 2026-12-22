import { Suspense } from "react";
import { notFound } from "next/navigation";
import { OfficeScreen, WorkspaceFallback } from "@/components/screens";

export const metadata = { title: "Back office" };

type Props = { params: Promise<{ section?: string[] }> };
async function Content({ params }: Props) {
  const { section = [] } = await params;
  if (section.length > 1 || (section[0] && !["sales", "orders", "challans", "enquiries", "customers", "items", "tally"].includes(section[0]))) notFound();
  return <OfficeScreen section={section[0] || ""} />;
}

export default function OfficePage(props: Props) {
  return <Suspense fallback={<WorkspaceFallback />}><Content {...props} /></Suspense>;
}
