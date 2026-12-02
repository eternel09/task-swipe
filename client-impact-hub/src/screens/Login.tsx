import { useState } from "react";
import { LogIn } from "lucide-react";
import { signIn } from "../data/apiRepository";
import { ICON, Logo } from "../ui/kit";

export function Login({ onSignedIn, expired }: { onSignedIn: () => void; expired?: boolean }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    const err = await signIn(password);
    setBusy(false);
    if (err) setError(err);
    else onSignedIn();
  };
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <form className="card w-full max-w-[400px] !p-8" onSubmit={submit}>
        <Logo name="Client Impact Hub" />
        <h1 className="mt-6 text-[24px] font-medium leading-tight">Sign in</h1>
        <p className="mt-1 text-ink-2">{expired ? "Your session has expired. Sign in again to continue." : "Enter the access password to open the portfolio."}</p>
        <label className="mt-5 block">
          <span className="lbl">Password</span>
          <input className={`inp ${error ? "bad" : ""}`} type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => { setPassword(e.target.value); setError(null); }} aria-invalid={!!error} aria-describedby={error ? "login-error" : undefined} />
        </label>
        {error && <p id="login-error" role="alert" className="mt-2 text-[13.5px] text-crit">{error}</p>}
        <button className="btn primary mt-5 w-full" type="submit" disabled={!password || busy}><LogIn {...ICON} />{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}
