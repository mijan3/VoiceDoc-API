import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import Workspace from "./workspace";

async function PrivateDashboard() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");
  return <Workspace email={user.email ?? "Signed-in user"} />;
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="vd-loading">Loading your workspace…</p>}>
      <PrivateDashboard />
    </Suspense>
  );
}