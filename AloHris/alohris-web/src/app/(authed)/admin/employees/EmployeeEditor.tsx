"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, History } from "lucide-react";
import { Wrapper, TextField, Button } from "~/components";
import { api, useAccount } from "~/trpc/react";
import { routes } from "~/utils/url.config";
import { fields } from "./config/formFields";
import { useEmployeeForm } from "./config/useEmployeeForm";
import type { EmployeeSummary } from "@alohris/shared-types";

function Form({ employee }: { employee?: EmployeeSummary }) {
  const { save, register, formState } = useEmployeeForm(employee);
  const { readOnly } = useAccount();
  return (
    <form method="post" onSubmit={save} className="card editor">
      <h2>Profile details</h2>
      {fields.map((f) => (
        <TextField
          key={f.name}
          {...register(f.name)}
          label={f.label}
          placeholder={f.placeholder}
          readOnly={readOnly || (!!employee && f.name === "employeeNo")}
          error={formState.errors[f.name]?.message}
        />
      ))}
      {formState.errors.root && (
        <p className="error" role="alert">
          {formState.errors.root.message}
        </p>
      )}
      <div className="form-actions">
        <Link className="button secondary" href={routes.employees}>
          {readOnly ? "Back" : "Cancel"}
        </Link>
        {!readOnly && (
          <Button
            type="submit"
            disabled={formState.isSubmitting || (!!employee && !formState.isDirty)}
          >
            {formState.isSubmitting ? "Saving…" : employee ? "Save changes" : "Create employee"}
          </Button>
        )}
      </div>
    </form>
  );
}
export function EmployeeEditor({ id }: { id?: string }) {
  const { readOnly } = useAccount();
  const [poll, setPoll] = useState(true);
  const { data, error } = api.employees.get.useQuery(
    { id: id ?? "" },
    {
      enabled: !!id,
      refetchInterval: (query) => {
        const profile = query.state.data;
        return poll && profile && profile.revision !== profile.history[0]?.revision ? 3000 : false;
      },
    },
  );
  return (
    <Wrapper
      title={id ? (readOnly ? "Employee profile" : "Edit employee") : "Add employee"}
      description={
        id ? "View profile details and revision history." : "Create a profile in this workspace."
      }
      actions={
        <Link className="text-link" href={routes.employees}>
          <ArrowLeft size={17} />
          Directory
        </Link>
      }
    >
      {id && !data ? (
        <div className="card empty">{error ? "Employee unavailable." : "Loading profile…"}</div>
      ) : (
        <div className="editor-grid">
          <Form employee={data} />
          {data && (
            <section className="card timeline">
              <h2>
                <History size={19} />
                Revision history
              </h2>
              {data.history[0]?.revision !== data.revision && (
                <div className="pending">
                  History is updating.{" "}
                  <button onClick={() => setPoll(!poll)}>{poll ? "Pause" : "Resume"}</button>
                </div>
              )}
              {data.history.map((event) => (
                <div className="revision" key={event.revision}>
                  <strong>{event.action === "ADDED" ? "Profile created" : "Name updated"}</strong>
                  <p>{event.name}</p>
                  <small>
                    Rev. {event.revision} · {event.actor} · {new Date(event.time).toLocaleString()}
                  </small>
                </div>
              ))}
            </section>
          )}
        </div>
      )}
    </Wrapper>
  );
}
