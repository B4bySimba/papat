"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccess } from "@/components/AccessProvider";
import { loginPath } from "@/lib/login-path";
import { postAuth } from "./post-auth";

export function ChangePasswordForm() {
  const { me } = useAccess();
  const router = useRouter();
  const [form, setForm] = useState({ current: "", next: "", again: "" });
  // "done" holds the form shut while the app loads.
  const [phase, setPhase] = useState<"idle" | "saving" | "done">("idle");
  const [error, setError] = useState("");
  const busy = phase !== "idle";
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (form.next !== form.again) return setError("The new passwords don't match.");
    setPhase("saving");
    setError("");
    const result = await postAuth("/api/auth/password", { current: form.current, next: form.next });
    if (result.ok) {
      setPhase("done");
      window.location.replace("/");
      return;
    }
    if (result.status === 401) return window.location.replace(loginPath("/change-password"));
    setPhase("idle");
    setError(result.message);
  };

  const signOut = async () => {
    setPhase("done");
    await fetch("/api/logout", { method: "POST" }).catch(() => null);
    window.location.replace("/login");
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-2xl font-bold">Set your password</h1>
        <p className="text-muted-foreground text-sm text-balance">
          {me?.mustChangePassword
            ? `Welcome${me.name ? `, ${me.name}` : ""}. Replace the temporary password with one only you know.`
            : "Change the password you log in with."}
        </p>
      </div>
      <input type="text" autoComplete="username" value={me?.username ?? ""} readOnly hidden />
      <div className="grid gap-3">
        <Label htmlFor="current">{me?.mustChangePassword ? "Temporary password" : "Current password"}</Label>
        <Input id="current" type="password" autoComplete="current-password" required readOnly={busy} value={form.current} onChange={set("current")} />
      </div>
      <div className="grid gap-3">
        <Label htmlFor="next">New password</Label>
        <Input id="next" type="password" autoComplete="new-password" minLength={8} required readOnly={busy} value={form.next} onChange={set("next")} />
        <p className="text-muted-foreground text-xs">At least 8 characters.</p>
      </div>
      <div className="grid gap-3">
        <Label htmlFor="again">New password again</Label>
        <Input id="again" type="password" autoComplete="new-password" required readOnly={busy} value={form.again} onChange={set("again")} />
      </div>
      {error && (
        <p role="alert" className="text-destructive text-center text-sm">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={busy}>
        {phase === "done" ? "Saved, opening..." : busy ? "Saving..." : "Save password"}
      </Button>
      <div className="text-muted-foreground flex justify-center gap-6 text-sm">
        {!me?.mustChangePassword && (
          <button type="button" className="underline-offset-4 hover:underline disabled:opacity-50" disabled={busy} onClick={() => (history.length > 1 ? router.back() : router.replace("/"))}>
            Back
          </button>
        )}
        <button type="button" className="underline-offset-4 hover:underline disabled:opacity-50" disabled={busy} onClick={signOut}>
          Log out
        </button>
      </div>
    </form>
  );
}
