"use client";
import { createTRPCReact } from "@trpc/react-query";
import { httpBatchLink } from "@trpc/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { useState, useEffect, createContext, useContext } from "react";
import type { AppRouter } from "~/server/api/root";
import type { Identity } from "@alohris/shared-types";
import { createQueryClient, clearAccount } from "./query-client";
import { useNavigationStore } from "~/store/useNavigationStore";

export const api = createTRPCReact<AppRouter>();
const Account = createContext<Identity | null>(null);
export function useAccount() {
  const identity = useContext(Account);
  if (!identity) throw Error("Session missing");
  return identity;
}
export function Provider({
  children,
  identity,
}: {
  children: React.ReactNode;
  identity: Identity;
}) {
  const [queryClient] = useState(createQueryClient);
  const [client] = useState(() =>
    api.createClient({
      links: [
        httpBatchLink({
          url: "/api/trpc",
          fetch: async (input, init) => {
            const res = await fetch(input, init);
            if (res.status === 401) {
              clearAccount(queryClient);
              location.replace("/login");
            }
            return res;
          },
        }),
      ],
    }),
  );
  useEffect(() => {
    const channel = new BroadcastChannel("alohris:session");
    const reset = () => {
      clearAccount(queryClient);
      useNavigationStore.getState().reset();
    };
    channel.onmessage = () => {
      reset();
      location.replace("/login");
    };
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        reset();
        location.reload();
      }
    };
    addEventListener("pageshow", onShow);
    return () => {
      channel.close();
      removeEventListener("pageshow", onShow);
      reset();
    };
  }, [queryClient]);
  return (
    <Account.Provider value={identity}>
      <QueryClientProvider client={queryClient}>
        <api.Provider queryClient={queryClient} client={client}>
          {children}
        </api.Provider>
      </QueryClientProvider>
    </Account.Provider>
  );
}
