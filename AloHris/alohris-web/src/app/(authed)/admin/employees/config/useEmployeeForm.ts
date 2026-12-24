import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useRef, type FormEvent } from "react";
import { api } from "~/trpc/react";
import { formSchema, type FormValues } from "./formSchema";
import type { EmployeeSummary } from "@alohris/shared-types";
import { routes } from "~/utils/url.config";
export function useEmployeeForm(employee?: EmployeeSummary) {
  const methods = useForm<FormValues>({
    defaultValues: { name: employee?.name ?? "", employeeNo: employee?.employeeNo ?? "" },
    resolver: zodResolver(formSchema),
  });
  const request = useRef<{ input: string; id: string } | null>(null);
  const create = api.employees.create.useMutation(),
    update = api.employees.update.useMutation();
  const utils = api.useUtils(),
    router = useRouter();
  const save = (event: FormEvent<HTMLFormElement>) =>
    methods.handleSubmit(async (data) => {
      const input = JSON.stringify(data);
      if (request.current?.input !== input) request.current = { input, id: crypto.randomUUID() };
      const requestId = request.current.id;
      try {
        if (employee)
          await update.mutateAsync({
            employeeId: employee.id,
            expectedRevision: employee.revision,
            name: data.name,
            requestId,
          });
        else await create.mutateAsync({ ...data, requestId });
        await Promise.all([utils.employees.invalidate(), utils.jobs.invalidate()]);
        router.push(routes.employees);
      } catch (e) {
        methods.setError("root", {
          message: e instanceof Error ? e.message : "Could not save. Try again.",
        });
      }
    })(event);
  return { save, ...methods };
}
