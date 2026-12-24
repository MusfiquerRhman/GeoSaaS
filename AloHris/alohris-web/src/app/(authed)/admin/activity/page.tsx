"use client";
import { BellRing, Download, FileBarChart2, RotateCcw } from "lucide-react";
import { api, useAccount } from "~/trpc/react";
import { Wrapper, Button, Table } from "~/components";
const labels: Record<string, string> = {
  "history.employee": "Employee history",
  "notification.test": "Test notification",
  "report.daily": "Daily employee summary",
};
export default function Activity() {
  const q = api.jobs.list.useQuery(undefined, { refetchInterval: 5000 });
  const sample = api.jobs.sample.useMutation({
    onSuccess: () => {
      void q.refetch();
    },
  });
  const replay = api.jobs.replay.useMutation({
    onSuccess: () => {
      void q.refetch();
    },
  });
  const { readOnly } = useAccount();
  const listed = q.data?.find((row) => row.id === sample.data?.id);
  const old = api.jobs.get.useQuery(
    { id: sample.data?.id ?? "" },
    { enabled: !!sample.data && !listed, refetchInterval: 5000 },
  );
  const recent = listed ?? old.data;
  const error = q.error || sample.error || replay.error;
  return (
    <Wrapper
      title="Activity"
      description="Monitor the latest 60 jobs in this workspace."
      actions={
        !readOnly && (
          <div className="actions">
            <Button
              className="secondary"
              disabled={sample.isPending}
              onClick={() =>
                sample.mutate({ kind: "notification.test", requestId: crypto.randomUUID() })
              }
            >
              <BellRing size={17} />
              Test notification
            </Button>
            <Button
              disabled={sample.isPending}
              onClick={() =>
                sample.mutate({ kind: "report.daily", requestId: crypto.randomUUID() })
              }
            >
              <FileBarChart2 size={17} />
              Daily report
            </Button>
          </div>
        )
      }
    >
      {error && (
        <p className="error" role="alert">
          {error.message}
        </p>
      )}
      {recent && (
        <div className="notice" role="status">
          {recent.message ??
            (recent.state === "completed" ? (
              <a className="text-link" href={"/api/v1/jobs/" + recent.id + "/download"}>
                <Download size={16} />
                Download today’s report
              </a>
            ) : (
              "Job " + recent.state
            ))}
        </div>
      )}
      <section className="card">
        {q.data?.length ? (
          <Table columns={["Job", "Status", "Submitted", "Attempts", "Actions"]}>
            {q.data.map((job) => (
              <tr key={job.id}>
                <td>
                  <strong>{labels[job.kind] ?? job.kind}</strong>
                  {job.message && <small className="block">{job.message}</small>}
                </td>
                <td>
                  <span className={"status " + job.state}>{job.state}</span>
                  {job.error && <small className="block">{job.error}</small>}
                </td>
                <td data-label="Submitted">{new Date(job.createdAt).toLocaleString()}</td>
                <td data-label="Attempts">{job.attempts}</td>
                <td>
                  {job.state === "completed" && job.kind === "report.daily" ? (
                    <a className="text-link" href={"/api/v1/jobs/" + job.id + "/download"}>
                      <Download size={15} />
                      CSV
                    </a>
                  ) : job.state === "failed" && !readOnly ? (
                    <button
                      className="text-link"
                      disabled={replay.isPending}
                      onClick={() => replay.mutate({ id: job.id })}
                    >
                      <RotateCcw size={16} />
                      Retry
                    </button>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="empty">{q.isLoading ? "Loading activity…" : "No jobs to display."}</p>
        )}
      </section>
    </Wrapper>
  );
}
