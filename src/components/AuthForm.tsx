"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, AlertCircle, LogIn } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function AuthForm({
  initialMode = "signin",
  nextPath = "/onboarding",
  supabaseConfigured,
  initialError,
}: {
  initialMode?: "signin" | "signup";
  nextPath?: string;
  supabaseConfigured: boolean;
  initialError?: string | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(initialError ?? null);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialError === "auth_callback_failed"
      ? "Authentication callback could not be verified. Please try signing in again."
      : null,
  );
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const validateEmailField = (val: string): string | null => {
    if (!val.trim()) return "Enter your email address.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim())) {
      return "Enter an email address in the format student@umn.edu.";
    }
    return null;
  };

  const validatePasswordField = (val: string): string | null => {
    if (!val) return "Enter your password.";
    if (mode === "signup" && val.length < 8) {
      return "Use at least 8 characters for your password.";
    }
    return null;
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setErrorMessage("Supabase credentials are not configured in .env.local.");
      return;
    }

    setLoading(true);
    const origin = window.location.origin;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
      },
    });
    if (error) {
      setErrorMessage(error.message);
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const eErr = validateEmailField(email);
    const pErr = validatePasswordField(password);
    setEmailError(eErr);
    setPasswordError(pErr);

    if (eErr) {
      emailRef.current?.focus();
      return;
    }
    if (pErr) {
      passwordRef.current?.focus();
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setErrorMessage("Supabase credentials are not configured in .env.local.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "signup") {
        const origin = window.location.origin;
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent("/onboarding")}`,
          },
        });
        if (error) {
          setErrorMessage(error.message);
        } else if (data.session) {
          router.push("/onboarding");
          router.refresh();
        } else {
          setStatusMessage(
            "Verification link sent to your email. Confirm your address to finish creating your Gradpath account.",
          );
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          setErrorMessage(error.message);
        } else if (data.user) {
          const { data: profile } = await supabase
            .from("student_profiles")
            .select("onboarding_completed")
            .eq("user_id", data.user.id)
            .maybeSingle();

          if (!profile || !profile.onboarding_completed) {
            router.push("/onboarding");
          } else {
            router.push(nextPath === "/onboarding" ? "/dashboard" : nextPath);
          }
          router.refresh();
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="shadow-sm">
      <CardHeader className="space-y-1">
        <CardTitle className="text-2xl">
          {mode === "signin" ? "Sign in to Gradpath" : "Create your Gradpath account"}
        </CardTitle>
        <CardDescription>
          Save your parsed APAS audit, track requirement progress, and persist your graduation plan.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5 pt-5">
        {!supabaseConfigured ? (
          <Alert variant="warning">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#7c3e08]" aria-hidden="true" />
            <div>
              <AlertTitle className="text-sm text-[#6c3608]">Supabase Authentication Not Configured</AlertTitle>
              <AlertDescription className="text-[#6c3608]">
                Add <code className="font-code">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                <code className="font-code">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> to{" "}
                <code className="font-code">.env.local</code> and enable Google + Email providers in
                your Supabase Auth settings.
              </AlertDescription>
            </div>
          </Alert>
        ) : null}

        <div
          className="grid grid-cols-2 rounded-lg border border-zinc-200 bg-zinc-100/80 p-1"
          role="tablist"
          aria-label="Authentication mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signin"}
            onClick={() => {
              setMode("signin");
              setErrorMessage(null);
              setEmailError(null);
              setPasswordError(null);
            }}
            className={`relative min-h-9 rounded-md text-sm font-medium transition-all ${
              mode === "signin"
                ? "bg-white text-zinc-950 shadow-xs ring-1 ring-zinc-200/80 after:absolute after:inset-x-4 after:bottom-0 after:h-0.5 after:rounded-full after:bg-[#7a0019]"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            onClick={() => {
              setMode("signup");
              setErrorMessage(null);
              setEmailError(null);
              setPasswordError(null);
            }}
            className={`relative min-h-9 rounded-md text-sm font-medium transition-all ${
              mode === "signup"
                ? "bg-white text-zinc-950 shadow-xs ring-1 ring-zinc-200/80 after:absolute after:inset-x-4 after:bottom-0 after:h-0.5 after:rounded-full after:bg-[#7a0019]"
                : "text-zinc-600 hover:text-zinc-950"
            }`}
          >
            Create Account
          </button>
        </div>

        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={loading || !supabaseConfigured}
          onClick={handleGoogleSignIn}
          className="w-full"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          <span>Continue with Google</span>
        </Button>

        <div className="relative flex items-center py-0.5">
          <div className="flex-grow border-t border-zinc-200" />
          <span className="mx-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Or with email
          </span>
          <div className="flex-grow border-t border-zinc-200" />
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="auth-email">Email address</Label>
            <span id="auth-email-hint" className="block text-xs text-zinc-500">
              Format: student@umn.edu
            </span>
            <Input
              ref={emailRef}
              id="auth-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError(validateEmailField(e.target.value));
              }}
              onBlur={() => setEmailError(validateEmailField(email))}
              aria-invalid={emailError ? "true" : "false"}
              aria-describedby={emailError ? "auth-email-hint auth-email-error" : "auth-email-hint"}
              className={emailError ? "user-invalid-fallback" : undefined}
            />
            {emailError ? (
              <p id="auth-email-error" className="flex items-center gap-1.5 text-xs font-medium text-[#872429]">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{emailError}</span>
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="auth-password">Password</Label>
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#7a0019] hover:underline"
              >
                {showPassword ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hide</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Show</span>
                  </>
                )}
              </button>
            </div>
            {mode === "signup" ? (
              <span id="auth-password-hint" className="block text-xs text-zinc-500">
                Minimum 8 characters. Do not reuse your MyU university password.
              </span>
            ) : null}
            <Input
              ref={passwordRef}
              id="auth-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
              minLength={mode === "signup" ? 8 : 1}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (passwordError) setPasswordError(validatePasswordField(e.target.value));
              }}
              onBlur={() => setPasswordError(validatePasswordField(password))}
              aria-invalid={passwordError ? "true" : "false"}
              aria-describedby={
                [
                  mode === "signup" ? "auth-password-hint" : null,
                  passwordError ? "auth-password-error" : null,
                ]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              className={passwordError ? "user-invalid-fallback" : undefined}
            />
            {passwordError ? (
              <p id="auth-password-error" className="flex items-center gap-1.5 text-xs font-medium text-[#872429]">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{passwordError}</span>
              </p>
            ) : null}
          </div>

          <div aria-live="polite" className="space-y-2">
            {errorMessage ? (
              <Alert variant="destructive" role="alert">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <AlertDescription className="font-medium opacity-100">{errorMessage}</AlertDescription>
              </Alert>
            ) : null}
            {statusMessage && !errorMessage ? (
              <Alert variant="success" role="status">
                <AlertDescription className="font-medium opacity-100">{statusMessage}</AlertDescription>
              </Alert>
            ) : null}
          </div>

          <Button
            type="submit"
            size="lg"
            disabled={loading || !supabaseConfigured}
            className="w-full"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>
              {loading
                ? "Please wait..."
                : mode === "signin"
                  ? "Sign In"
                  : "Create Account"}
            </span>
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
