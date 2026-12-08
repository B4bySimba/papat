"use client";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { generateCSRFToken } from "@/lib/csrf";
import { postAuth } from "./post-auth";

export function LoginForm({
  next,
  className,
  ...props
}: React.ComponentProps<"form"> & { next: string }) {
  const [showPassword, setShowPassword] = useState(false);
  // "done" holds the form shut while the app loads: no second login, no edits.
  const [phase, setPhase] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");
  const passwordRef = useRef<HTMLInputElement>(null);
  const busy = phase !== "idle";

  // Toasts left over from the page the session ended on.
  useEffect(() => {
    toast.dismiss();
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    setPhase("sending");
    setError("");

    const csrfToken = generateCSRFToken();
    document.cookie = `csrf_token=${csrfToken}; path=/; SameSite=Strict; Max-Age=300`;

    await new Promise((r) => setTimeout(r, 0));

    const result = await postAuth(
      "/api/auth",
      { username: form.get("username"), password: form.get("password") },
      { "x-csrf-token": csrfToken },
    );
    if (result.ok) {
      setPhase("done");
      // A full load, so the app starts with this user's rights.
      window.location.replace(result.data.mustChangePassword ? "/change-password" : next);
      return;
    }

    setPhase("idle");
    setError(result.message);
    if (result.status === 401 && passwordRef.current) {
      passwordRef.current.value = "";
      passwordRef.current.focus();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={cn("flex flex-col gap-6", className)}
      {...props}
    >
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-2xl font-bold">Login to your account</h1>
        <p className="text-muted-foreground text-sm text-balance">
          Enter your username and password
        </p>
      </div>
      <div className="grid gap-6">
        <div className="grid gap-3">
          <Label htmlFor="username">Username</Label>
          <Input
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            readOnly={busy}
          />
        </div>
        <div className="grid gap-3">
          <Label htmlFor="password">Password</Label>
          <div className="relative">
            <Input
              id="password"
              name="password"
              ref={passwordRef}
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              readOnly={busy}
            />
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
        {error && (
          <p role="alert" className="text-destructive text-center text-sm">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={busy}>
          {phase === "done" ? "Signed in, opening..." : busy ? "Logging in..." : "Login"}
        </Button>
        <p className="text-muted-foreground text-center text-sm">
          Forgot your password? Ask an admin to reset it.
        </p>
      </div>
      
    </form>
  );
}
