"use client";
import Link from "next/link";
import { useState } from "react";
import type { FormEvent } from "react";
import { Brand, errorText, Icon, send } from "./ui";

export default function SignIn() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await send("login", { password: new FormData(event.currentTarget).get("password") });
      window.location.reload();
    } catch (error) {
      setError(errorText(error));
      setPending(false);
    }
  }
  return <main className="signin"><div className="panel"><Brand href="/shop" /><h1>Staff sign-in</h1>
    <form className="form" onSubmit={submit}>
      <label>Workspace password<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="button primary" disabled={pending}><Icon name="lock" size={16} />{pending ? "Signing in…" : "Sign in"}</button>
    </form><div className="modal-actions"><Link className="text-button" href="/shop">Visit the online shop <Icon name="arrow" size={16} /></Link></div></div></main>;
}
