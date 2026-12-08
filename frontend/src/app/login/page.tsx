import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { AuthShell } from "@/components/auth/AuthShell";
import { fetchMe } from "@/lib/backend";
import { safeNext } from "@/lib/login-path";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = safeNext((await searchParams).next);
  const me = await fetchMe();
  if (me) redirect(me.mustChangePassword ? "/change-password" : next);

  return (
    <AuthShell>
      <LoginForm next={next} />
    </AuthShell>
  );
}
