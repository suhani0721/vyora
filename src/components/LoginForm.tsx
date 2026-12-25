"use client";
import { useState } from "react";
import { post } from "@/lib/client/api";
import { Form } from "./ui";

export function LoginForm() {
  const [isNew, setNew] = useState(false), [name, setName] = useState(""), [email, setEmail] = useState(""), [password, setPassword] = useState("");
  return (
    <div className="stack">
      <h1>{isNew ? "Create your account" : "Log in"}</h1>
      <Form label={isNew ? "Create account" : "Log in"} submit={async () => { await post(`/api/auth/${isNew ? "signup" : "login"}`, { name, email, password }); location.href = "/app"; }}>
        {isNew && <label>Your name<input required maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>}
        <label>Email<input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Password{isNew && " (8 characters or more)"}<input required type="password" minLength={isNew ? 8 : 1} autoComplete={isNew ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      </Form>
      <button className="btn plain" onClick={() => setNew(!isNew)}>{isNew ? "I already have an account" : "Create a new account"}</button>
    </div>
  );
}
export function DemoButton() {
  return <Form label="Open a demo shop" submit={async () => { try { await post("/api/auth/demo"); } catch (e) { if (!(e instanceof Error && e.message.startsWith("Log out"))) throw e; } location.href = "/app"; }} />;
}
