import { redirect } from "next/navigation";
import { accountKey } from "@alohris/shared-types";
import { session } from "~/server/_utils/session";
import { Provider } from "~/trpc/react";
import { SideBar } from "~/components";
export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const identity = await session();
  if (!identity) redirect("/login");
  return (
    <Provider key={accountKey(identity)} identity={identity}>
      <SideBar />
      {children}
    </Provider>
  );
}
