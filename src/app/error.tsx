'use client';

import { useEffect } from "react";
import Link from "next/link";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl p-8">
      <h1 className="text-xl font-bold break-words">Leads are temporarily unavailable</h1>
      <p className="mt-2 text-slate-600">Please try again shortly.</p>
      <div className="mt-4 flex items-center gap-3">
        <button
          onClick={() => reset()}
          className="rounded bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-700"
        >
          Try again
        </button>
        <Link href="/" className="text-sky-700 hover:underline">Back to the leads dashboard</Link>
      </div>
    </main>
  );
}
