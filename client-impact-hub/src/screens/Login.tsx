import { useState } from "react";
import { LogIn } from "lucide-react";
import { signIn, type SessionUser } from "../data/apiRepository";
import { ICON, Logo } from "../ui/kit";

export function Login({ onSignedIn, expired }: { onSignedIn: (user: SessionUser) => void; expired?: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || busy) return;
    setBusy(true);
    const res = await signIn(email, password);
    setBusy(false);
    if (typeof res === "string") setError(res);
    else onSignedIn(res);
  };
  return (
    <main className="login">
      <div className="login-art" aria-hidden="true">
        <svg viewBox="0 0 200 120"><path d="M10 110 L100 20 L190 110 L160 110 L100 50 L40 110 Z" fill="var(--surface)" /></svg>
        <p className="num">Every client-impacting issue, in one place, ready for the ExCo.</p>
      </div>
      <form className="login-card" onSubmit={submit}>
        <Logo name="Client Impact Hub" />
        <h1 className="mt-7 text-[30px] font-medium leading-tight tracking-[-0.01em]">Sign in</h1>
        <p className="mt-1 text-ink-2">{expired ? "Your session has expired. Sign in again to continue." : "Use your email and password to open the portfolio."}</p>
        <label className="mt-6 block">
          <span className="lbl">Email</span>
          <input className={`inp ${error ? "bad" : ""}`} type="email" autoComplete="username" autoFocus value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} />
        </label>
        <label className="mt-3.5 block">
          <span className="lbl">Password</span>
          <input className={`inp ${error ? "bad" : ""}`} type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setError(null); }} aria-invalid={!!error} aria-describedby={error ? "login-error" : undefined} />
        </label>
        {error && <p id="login-error" role="alert" className="mt-2 text-[13.5px] text-crit">{error}</p>}
        <button className="btn primary mt-6 w-full !py-2.5" type="submit" disabled={!email || !password || busy}><LogIn {...ICON} />{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}
