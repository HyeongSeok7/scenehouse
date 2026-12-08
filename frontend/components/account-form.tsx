"use client";

import Link from "next/link";
import { ArrowRight, LogOut, Ticket, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { errorMessage, getSession, write } from "../lib/api-browser";
import type { AuthSession, Role } from "../lib/types";

export function AccountForm({ destination }: { destination: string | null }) {
  const [data, setData] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  useEffect(() => {
    let mounted = true;
    getSession().then(session => { if (mounted) setData(session); })
      .catch(error => { if (mounted) setMessage(errorMessage(error)); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  function goToAccount(session: AuthSession) {
    const route = session.user?.role === "OPERATOR" ? "/studio" : "/tickets";
    router.push(destination?.startsWith("/studio") && route !== "/studio" ? route : destination ?? route);
  }

  async function authenticate(path: string, body: object) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const start = data ?? await getSession();
      const session = await write<AuthSession>(path, body, start.csrfToken);
      setData(session);
      goToAccount(session);
    } catch (error) {
      setMessage(errorMessage(error));
      getSession().then(setData).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (!data || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await write<void>("/auth/logout", {}, data.csrfToken);
      setData(await getSession());
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const email = String(values.get("email") ?? "").trim();
    const password = String(values.get("password") ?? "");
    const payload = mode === "register" ? { name: String(values.get("name") ?? "").trim(), email, password } : { email, password };
    void authenticate("/auth/" + mode, payload);
  }

  function startDemo(role: Role) {
    void authenticate("/auth/demo", { role });
  }

  return <div className="account-panel">
    <p className="section-label"><span /> SCENE HOUSE ACCOUNT</p>
    {data?.user ? <>
      <h2>{data.user.name} 님</h2><p>{data.user.role === "OPERATOR" ? "운영자 계정으로 로그인했습니다." : "예약, 대기 상태, 예매 번호를 확인할 수 있습니다."}</p>
      <div className="session-profile"><UserRound size={26} aria-hidden="true" /><div><strong>{data.user.name}</strong><p>{data.user.email}</p></div></div>
      <div className="account-buttons">
        <Link className="button primary" href={data.user.role === "OPERATOR" ? "/studio" : destination?.startsWith("/shows/") ? destination : "/tickets"}><Ticket size={17} aria-hidden="true" /> {data.user.role === "OPERATOR" ? "운영자 스튜디오" : destination?.startsWith("/shows/") ? "공연 예매로 돌아가기" : "내 티켓 확인"}</Link>
        <button className="button outline" type="button" disabled={busy} onClick={() => void logout()}><LogOut size={17} aria-hidden="true" /> {busy ? "처리 중…" : "로그아웃"}</button>
      </div>
      {message && <p className="form-message" role="alert">{message}</p>}
    </> : <>
      <h2>{mode === "login" ? "로그인" : "회원가입"}</h2>
      <p>{destination === "/studio" ? "등록된 운영자 계정으로 로그인해 주세요." : "예매하고 내 티켓을 확인할 수 있어요."}</p>
      <form className="form-stack" onSubmit={submit} key={mode}>
        {mode === "register" && <label>이름<input name="name" autoComplete="name" required maxLength={60} /></label>}
        <label>이메일<input name="email" type="email" autoComplete="email" required maxLength={180} placeholder="name@example.com" /></label>
        <label>비밀번호<input name="password" type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={mode === "register" ? 10 : undefined} maxLength={72} aria-describedby={mode === "register" ? "password-hint" : undefined} required /></label>
        {mode === "register" && <p id="password-hint" className="form-hint">10자 이상 입력해 주세요.</p>}
        {message && <p role="alert" className="form-message">{message}</p>}
        <button type="submit" className="button primary" disabled={busy || loading}>{loading ? "계정 확인 중…" : busy ? "처리 중…" : mode === "login" ? "로그인" : "계정 만들기"}<ArrowRight size={17} aria-hidden="true" /></button>
      </form>
      <p className="account-switch">{mode === "login" ? "처음 오셨나요?" : "이미 계정이 있나요?"} <button type="button" onClick={() => { setMessage(""); setMode(mode === "login" ? "register" : "login"); }}>{mode === "login" ? "회원가입" : "로그인"}</button></p>
      {(data?.demoEnabled || data?.demoOperatorEnabled) && <div className="demo-actions">
        {data?.demoEnabled && destination !== "/studio" && <button type="button" className="button outline" disabled={busy} onClick={() => startDemo("PATRON")}>관객으로 체험</button>}
        {data?.demoOperatorEnabled && (destination === "/studio" || (!destination && mode === "login")) && <button type="button" className="button outline" disabled={busy} onClick={() => startDemo("OPERATOR")}>운영 화면 체험</button>}
      </div>}
    </>}
  </div>;
}
