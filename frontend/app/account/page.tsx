import type { Metadata } from "next";
import Image from "next/image";
import { AccountForm } from "../../components/account-form";
import { safeDestination } from "../../lib/format";

export const metadata: Metadata = { title: "계정" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <section className="container account-wrapper">
    <div className="account-art"><Image src="/art/hero.webp" alt="" fill sizes="(max-width: 800px) 1px, 520px" /><div><p className="section-label">SCENE HOUSE</p><h1>당신의 자리가<br />기다리고 있습니다.</h1></div></div>
    <AccountForm destination={safeDestination(typeof next === "string" ? next : null)} />
  </section>;
}
