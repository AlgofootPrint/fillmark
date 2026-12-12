import { Suspense } from "react";
import { ReportView } from "@/components/ReportView";

export const metadata = { title: "Execution report — Slipmark" };

export default function ReportPage() {
  return (
    <Suspense fallback={null}>
      <ReportView />
    </Suspense>
  );
}
