import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchAuthenticatedUser } from "@/lib/queryClient";
import { replaceAuthSession } from "@/lib/authSession";

const field = "w-full rounded-lg border border-[#426754] bg-[#10291d] px-3 py-2 text-base text-[#f5ead8]";
const action = "w-full rounded-lg border border-[#a68a4c] bg-[#254632] px-4 py-3 font-semibold text-[#f5ead8] disabled:opacity-50";

async function post(path: string, body: object) {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof result?.message === "string" ? result.message : "Request failed. Please try again.");
  if (!result) throw new Error("Unable to confirm the request. Please contact support.");
  return result;
}

export default function DeleteAccountPage() {
  const session = useQuery({
    queryKey: ["/api/auth/me"],
    queryFn: ({ signal }) => fetchAuthenticatedUser(signal),
    staleTime: 0,
    refetchOnMount: "always",
    retry: false,
  });
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deleted, setDeleted] = useState(false);
  const [supportName, setSupportName] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportError, setSupportError] = useState("");
  const [supportSent, setSupportSent] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const user = await post("/api/auth/login", { username: identifier.trim(), password });
      await replaceAuthSession(user);
      await session.refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally {
      setPassword("");
      setConfirmation(false);
      setBusy(false);
    }
  }

  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !confirmation || !password || !session.data || session.isFetching) return;
    setBusy(true);
    setError("");
    try {
      await post("/api/user/delete-account", { password });
      setDeleted(true);
      await replaceAuthSession(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete your account. Please contact support.");
    } finally {
      setPassword("");
      setConfirmation(false);
      setBusy(false);
    }
  }

  async function requestSupport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (supportBusy || supportSent) return;
    setSupportBusy(true);
    setSupportError("");
    try {
      await post("/api/support-message", {
        username: supportName.trim(),
        email: supportEmail.trim(),
        subject: "Account deletion request",
        message: supportMessage.trim(),
      });
      setSupportSent(true);
      setSupportMessage("");
    } catch (err) {
      setSupportError(err instanceof Error ? err.message : "Unable to send your request.");
    } finally {
      setSupportBusy(false);
    }
  }

  return (
    <main className="h-full w-full overflow-y-auto bg-gradient-to-b from-[#040a04] to-[#10291d] text-[#e8dfc9]"
      style={{ paddingTop: "max(24px, env(safe-area-inset-top))", paddingBottom: "max(32px, env(safe-area-inset-bottom))", touchAction: "pan-y" }}>
      <div className="mx-auto max-w-xl space-y-5 px-5 text-sm leading-relaxed">
        <header className="space-y-2">
          <a href="/auth" className="text-[#a5d9c4] underline">Para Pets</a>
          <h1 className="font-fantasy text-2xl text-[#e8cf92]">Delete your Para Pets account</h1>
          <p>Use this page to delete your Para Pets game account without installing the app. You may also request assistance below if you cannot access your account.</p>
        </header>
        <section className="space-y-2 rounded-xl border border-[#6b5633] bg-[#15251a] p-4">
          <h2 className="font-semibold text-[#e8cf92]">Before you delete</h2>
          <p>Deletion is permanent. You will lose your account, pets, inventory, coins, rewards and game progress. You cannot restore them by signing up again.</p>
          <p>Para Pets deletes the account and associated gameplay records handled by its account deletion system. A record of the email address and deletion date is retained to enforce a 30-day re-registration restriction. Some historical logs, support communications, backups or payment provider records may remain. Contact support to request help with remaining personal data and retention details.</p>
          <p><a href="/privacy" className="text-[#a5d9c4] underline">Read our Privacy Policy</a></p>
        </section>
        <section className="space-y-3 rounded-xl border border-[#426754] bg-[#0d2116] p-4">
          {deleted ? (
            <p role="status" className="text-[#a5d9c4]">Your account has been deleted and you have been signed out.</p>
          ) : session.isFetching ? (
            <p role="status">Checking your session…</p>
          ) : session.isError ? (
            <p role="alert">We could not verify your session. <button type="button" className="underline" onClick={() => void session.refetch()}>Try again</button> or request assistance below.</p>
          ) : session.data ? (
            <form className="space-y-3" onSubmit={deleteAccount}>
              <h2 className="font-semibold text-[#e8cf92]">Confirm account deletion</h2>
              <p>Signed in as <strong>{session.data.username}</strong>. Only this account will be deleted.</p>
              <label className="block space-y-1">Confirm your password
                <input className={field} type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} disabled={busy} />
              </label>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={confirmation} onChange={e => setConfirmation(e.target.checked)} disabled={busy} />
                <span>I understand that deletion is permanent and want to delete this account.</span>
              </label>
              <button type="submit" data-testid="button-confirm-web-account-deletion" disabled={busy || !confirmation || !password} className={action + " !bg-[#652d2d]"}>{busy ? "Deleting…" : "Permanently delete my account"}</button>
            </form>
          ) : (
            <form className="space-y-3" onSubmit={signIn}>
              <h2 className="font-semibold text-[#e8cf92]">Sign in to delete your account</h2>
              <label className="block space-y-1">Username or email
                <input className={field} autoComplete="username" autoCapitalize="none" required value={identifier} onChange={e => setIdentifier(e.target.value)} disabled={busy} />
              </label>
              <label className="block space-y-1">Password
                <input className={field} type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} disabled={busy} />
              </label>
              <button type="submit" className={action} disabled={busy || !identifier.trim() || !password}>{busy ? "Signing in…" : "Sign in"}</button>
            </form>
          )}
          {error && !deleted && <p role="alert" className="text-[#ffb4a9]">{error}</p>}
        </section>
        <section className="space-y-3 rounded-xl border border-[#426754] bg-[#0d2116] p-4">
          <h2 className="font-semibold text-[#e8cf92]">Can't access your account?</h2>
          <p>Send an account deletion request to Para Pets support. We will need to verify that you own the account before deleting it. Do not include your password or payment details.</p>
          {supportSent ? <p role="status" className="text-[#a5d9c4]">Your request has been sent to support. This does not yet delete your account.</p> : (
            <form className="space-y-3" onSubmit={requestSupport}>
              <label className="block space-y-1">Account username
                <input className={field} required maxLength={100} value={supportName} onChange={e => setSupportName(e.target.value)} disabled={supportBusy} />
              </label>
              <label className="block space-y-1">Account or contact email
                <input className={field} type="email" required maxLength={254} value={supportEmail} onChange={e => setSupportEmail(e.target.value)} disabled={supportBusy} />
              </label>
              <label className="block space-y-1">Deletion request details
                <textarea className={field} rows={3} maxLength={2000} required value={supportMessage} onChange={e => setSupportMessage(e.target.value)} disabled={supportBusy} placeholder="I would like to delete my Para Pets account." />
              </label>
              <button type="submit" className={action} disabled={supportBusy || !supportName.trim() || !supportEmail.trim() || !supportMessage.trim()}>{supportBusy ? "Sending…" : "Send deletion request"}</button>
              {supportError && <p role="alert" className="text-[#ffb4a9]">{supportError}</p>}
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
