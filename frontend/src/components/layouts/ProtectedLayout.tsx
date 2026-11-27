import { Outlet } from "react-router-dom";

export function ProtectedLayout() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <main className="mx-auto min-w-0 max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
