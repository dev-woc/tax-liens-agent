import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl p-8">
      <h1 className="text-xl font-bold break-words">Page not found</h1>
      <p className="mt-2 text-slate-600">The page you&apos;re looking for doesn&apos;t exist or may have moved.</p>
      <p className="mt-4">
        <Link href="/" className="text-sky-700 hover:underline">Back to the leads dashboard</Link>
      </p>
    </main>
  );
}
