import { BrandMark, BrandWordmark } from '../components/layout/Brand';

export function SetupScreen({ message }: { message: string }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="flex max-w-md flex-col gap-5">
        <span className="flex items-center gap-3">
          <BrandMark />
          <BrandWordmark />
        </span>
        <h1 className="font-display text-2xl font-semibold text-ink">Connect Golpo to Supabase</h1>
        <p className="text-[15px] leading-relaxed text-muted">{message}</p>
        <ol className="flex flex-col gap-2 text-sm text-muted">
          <li>1. Copy .env.example to .env in the project root.</li>
          <li>2. Paste your project URL and anon key from Supabase, under Project Settings then API.</li>
          <li>3. Restart the dev server.</li>
        </ol>
        <p className="text-sm text-muted">
          The SQL migration in supabase/migrations sets up the tables, policies and storage the app
          expects. The README explains how to apply it.
        </p>
      </div>
    </main>
  );
}
