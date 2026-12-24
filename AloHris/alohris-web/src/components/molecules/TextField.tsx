import type { ComponentPropsWithRef, ReactNode } from "react";
import { Input } from "../atoms/Input";
export function TextField({
  label,
  icon,
  action,
  error,
  ...input
}: ComponentPropsWithRef<"input"> & {
  label: string;
  icon?: ReactNode;
  action?: ReactNode;
  error?: string;
}) {
  return (
    <div className="field">
      <label htmlFor={input.id ?? input.name}>{label}</label>
      <div className="field-control">
        {icon}
        <Input id={input.id ?? input.name} aria-invalid={!!error} {...input} />
        {action}
      </div>
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
