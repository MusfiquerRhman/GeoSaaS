"use client";
import { useState, useSyncExternalStore } from "react";
import {
  Building2,
  UserRound,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowRight,
  LoaderCircle,
} from "lucide-react";
import { TextField, Button } from "~/components";
const subscribe = () => () => {};
export function LoginForm() {
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="login-form"
      method="post"
      action="/api/v1/session"
      onSubmit={async (e) => {
        e.preventDefault();
        const fields = Object.fromEntries(new FormData(e.currentTarget));
        setBusy(true);
        setError("");
        try {
          const res = await fetch("/api/v1/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(fields),
          });
          if (res.ok) {
            new BroadcastChannel("alohris:session").postMessage("changed");
            location.replace("/admin/employees");
            return;
          }
          setError((await res.json()).error);
        } catch {
          setError("Could not reach the server. Please try again.");
        }
        setBusy(false);
      }}
    >
      <TextField
        required
        name="code"
        label="Company code"
        placeholder="Enter company code"
        autoComplete="organization"
        autoCapitalize="characters"
        icon={<Building2 />}
      />
      <TextField
        required
        name="login"
        label="Username"
        placeholder="Enter username"
        autoComplete="username"
        icon={<UserRound />}
      />
      <TextField
        required
        name="password"
        label="Password"
        type={visible ? "text" : "password"}
        placeholder="Enter password"
        autoComplete="current-password"
        icon={<LockKeyhole />}
        action={
          <button
            type="button"
            className="icon-button"
            onClick={() => setVisible(!visible)}
            aria-label={visible ? "Hide password" : "Show password"}
          >
            {visible ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        }
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" disabled={!ready || busy}>
        {busy ? (
          <>
            <LoaderCircle className="animate-spin" size={19} />
            Signing in…
          </>
        ) : (
          <>
            Sign in <ArrowRight size={19} />
          </>
        )}
      </Button>
    </form>
  );
}
