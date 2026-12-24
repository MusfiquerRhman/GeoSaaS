import { redirect } from "next/navigation";
import { session } from "~/server/_utils/session";
import { Brand } from "~/components/atoms/Brand";
import { LoginForm } from "./LoginForm";
import { Landscape } from "./Landscape";
export const metadata = { title: "Sign in" };
export default async function Login() {
  if (await session()) redirect("/admin/employees");
  return (
    <main className="login-shell">
      <section className="login-panel">
        <div className="login-content">
          <Brand />
          <h1>Welcome back</h1>
          <p>Sign in to your company workspace.</p>
          <LoginForm />
        </div>
      </section>
      <Landscape />
    </main>
  );
}
