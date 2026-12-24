"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UsersRound, Activity, LogOut, Menu, X, Building2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { moduleMap } from "~/utils/moduleMap";
import { useNavigationStore } from "~/store/useNavigationStore";
import { useAccount } from "~/trpc/react";
import { Brand } from "../../atoms/Brand";

export function SideBar() {
  const user = useAccount(),
    path = usePathname(),
    queries = useQueryClient();
  const { open, toggle, reset } = useNavigationStore();
  const [error, setError] = useState(false);
  async function signOut() {
    try {
      const r = await fetch("/api/v1/session", { method: "DELETE" });
      if (!r.ok) throw Error();
      queries.clear();
      reset();
      new BroadcastChannel("alohris:session").postMessage("changed");
      location.replace("/login");
    } catch {
      setError(true);
    }
  }
  return (
    <>
      <header className="mobile-bar">
        <Brand />
        <button aria-expanded={open} aria-label="Menu" onClick={toggle}>
          {open ? <X /> : <Menu />}
        </button>
      </header>
      {open && <button className="backdrop" onClick={reset} aria-label="Close menu" />}
      <aside className={open ? "sidebar open" : "sidebar"}>
        <Brand />
        <div className="workspace">
          <Building2 size={20} />
          <div>
            <span>Workspace</span>
            <strong>{user.code}</strong>
          </div>
        </div>
        <p className="eyebrow">Administration</p>
        <nav>
          {moduleMap.map((link) => (
            <Link
              key={link.id}
              onClick={reset}
              href={link.href}
              aria-current={path.startsWith(link.href) ? "page" : undefined}
            >
              {link.id === "employees" ? <UsersRound size={19} /> : <Activity size={19} />}
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="account">
          <div className="avatar">{user.login[0].toUpperCase()}</div>
          <div>
            <strong>{user.login}</strong>
            <span>{user.readOnly ? "Read only" : "Administrator"}</span>
          </div>
          <button className="icon-button" onClick={signOut} aria-label="Sign out" title="Sign out">
            <LogOut size={19} />
          </button>
        </div>
        {error && <p className="error">Could not sign out. Please retry.</p>}
      </aside>
    </>
  );
}
