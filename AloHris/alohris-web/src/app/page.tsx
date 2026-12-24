import { redirect } from "next/navigation";
import { session } from "~/server/_utils/session";
export default async function Home() {
  redirect((await session()) ? "/admin/employees" : "/login");
}
