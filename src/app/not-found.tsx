import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-lime">404</p>
      <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-white">This track skipped.</h1>
      <p className="mt-2 max-w-md text-sm text-white/45">
        The page you were looking for is not in the catalog. Head back to Home, or search for something new.
      </p>
      <div className="mt-6 flex gap-2">
        <Link href="/" className="btn-primary">
          Back home
        </Link>
        <Link href="/search" className="btn-ghost">
          Search music
        </Link>
      </div>
    </div>
  );
}
