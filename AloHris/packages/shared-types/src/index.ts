export type Identity = {
  tenantId: string;
  generation: number;
  userId: string;
  login: string;
  code: string;
  readOnly: boolean;
};
export type EmployeeSummary = { id: string; employeeNo: string; name: string; revision: number };
export type ActorChange = { requestId: string; name: string };
export type CreateEmployee = ActorChange & { employeeNo: string };
export type UpdateEmployee = ActorChange & { employeeId: string; expectedRevision: number };
export type JobStatus = "pending" | "queued" | "running" | "failed" | "completed";
export function accountKey(identity: Identity) {
  return [identity.tenantId, identity.generation, identity.userId].join(":");
}
