"use client";
import { useState } from "react";
import Link from "next/link";
import { Plus, ChevronRight, ChevronLeft, UsersRound } from "lucide-react";
import { api, useAccount } from "~/trpc/react";
import { Wrapper, SearchField, Table, Button } from "~/components";
import { routes } from "~/utils/url.config";
import { useDebounced } from "~/hooks/useDebounced";
import { columns } from "./config/columns";
export default function Employees() {
  const { readOnly } = useAccount();
  const [search, setSearch] = useState(""),
    [offset, setOffset] = useState(0);
  const limit = 10;
  const q = api.employees.list.useQuery({ search: useDebounced(search), offset, limit });
  const total = q.data?.total ?? 0;
  return (
    <Wrapper
      title="Employees"
      description="Manage employee profiles and review changes."
      actions={
        !readOnly && (
          <Link className="button" href={routes.employees + "/new"}>
            <Plus size={18} />
            Add employee
          </Link>
        )
      }
    >
      <section className="card">
        <div className="toolbar">
          <h2>
            Directory <span className="count">{total}</span>
          </h2>
          <SearchField
            value={search}
            onChange={(v) => {
              setSearch(v);
              setOffset(0);
            }}
          />
        </div>
        {q.error ? (
          <div className="empty" role="alert">
            Could not load employees. <Button onClick={() => q.refetch()}>Retry</Button>
          </div>
        ) : q.isLoading ? (
          <p className="empty">Loading employees…</p>
        ) : !q.data?.items.length ? (
          <div className="empty">
            <UsersRound />
            {search ? "No employees match your search." : "No employees yet."}
          </div>
        ) : (
          <Table columns={columns}>
            {q.data.items.map((person) => {
              const path = routes.employees + "/edit/" + person.id;
              return (
                <tr key={person.id}>
                  <td>
                    <Link className="person" href={path}>
                      <span className="avatar">
                        {person.name
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((p) => p[0])
                          .join("")
                          .toUpperCase()}
                      </span>
                      {person.name}
                    </Link>
                  </td>
                  <td data-label="Employee number">{person.employeeNo}</td>
                  <td data-label="Revision">{person.revision}</td>
                  <td>
                    <Link className="text-link" href={path}>
                      {readOnly ? "View" : "Edit"}
                      <ChevronRight size={16} />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
        <div className="pagination">
          {total ? offset + 1 : 0}–{Math.min(total, offset + limit)} of {total}
          <button
            className="icon-button"
            aria-label="Previous page"
            onClick={() => setOffset(offset - limit)}
            disabled={!offset}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            className="icon-button"
            aria-label="Next page"
            onClick={() => setOffset(offset + limit)}
            disabled={offset + limit >= total}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </section>
    </Wrapper>
  );
}
