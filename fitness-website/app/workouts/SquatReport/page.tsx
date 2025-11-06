"use client";

import React from "react";
import { useSearchParams } from "next/navigation";
import SquatReport from "@/components/squat-report";

export default function Page() {
  const search = useSearchParams();
  const sessionId = search?.get("sessionId") || "";

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold mb-4">Squat Analysis Report</h1>
      {!sessionId ? (
        <div>Please provide a sessionId in the URL search params, e.g. <code>?sessionId=abc123</code></div>
      ) : (
        <SquatReport sessionId={sessionId} />
      )}
    </div>
  );
}
