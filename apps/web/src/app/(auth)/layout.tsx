import { Stethoscope } from 'lucide-react';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2 text-primary">
          <Stethoscope aria-hidden className="h-7 w-7" />
          <span className="text-xl font-bold tracking-tight">CRMCLINICAS</span>
        </div>
        <div className="rounded-card border bg-card p-6 shadow-sm sm:p-8">{children}</div>
      </div>
    </main>
  );
}
