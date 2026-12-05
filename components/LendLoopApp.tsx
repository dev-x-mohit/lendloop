"use client";

import { useEffect, useState } from "react";
import {
  Authenticated,
  Unauthenticated,
  useMutation,
  useQuery,
} from "convex/react";
import { SignInButton, UserButton } from "@clerk/nextjs";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import {
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Wrench,
  XCircle,
} from "lucide-react";

const CATEGORIES = [
  { value: "all", label: "All Categories" },
  { value: "power-tools", label: "Power Tools" },
  { value: "garden", label: "Garden" },
  { value: "kitchen", label: "Kitchen" },
  { value: "camping", label: "Camping" },
  { value: "automotive", label: "Automotive" },
  { value: "other", label: "Other" },
];

const CONDITIONS = ["like-new", "good", "fair"] as const;

type Tab = "browse" | "my-listings" | "my-requests" | "incoming" | "admin";

function formatRelativeTime(timestamp?: number): string | null {
  if (!timestamp) return null;
  const diffMs = Date.now() - timestamp;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) {
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    if (diffHours <= 0) return "Reminder sent just now";
    return `Reminder sent ${diffHours}h ago`;
  }
  return `Reminder sent ${diffDays} day${diffDays === 1 ? "" : "s"} ago`;
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    pending: "bg-amber-100 text-amber-800 border-amber-200",
    approved: "bg-emerald-100 text-emerald-800 border-emerald-200",
    declined: "bg-rose-100 text-rose-800 border-rose-200",
    returned: "bg-slate-100 text-slate-700 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
        styles[status] ?? styles.pending
      }`}
    >
      {status}
    </span>
  );
}

function PublicBoard() {
  const publicTools = useQuery(api.tools.listPublic);

  return (
    <section className="mx-auto max-w-4xl px-4 py-12">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">
              LendLoop
            </h1>
            <p className="mt-1 text-slate-600">
              Borrow what you need. Lend what you don’t.
            </p>
          </div>
          <SignInButton mode="modal">
            <button className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 transition cursor-pointer">
              Sign in to lend or borrow
            </button>
          </SignInButton>
        </div>

        <div className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Available Tools in the Neighborhood
          </h2>
          {publicTools === undefined ? (
            <p className="mt-4 text-sm text-slate-500">Loading available tools...</p>
          ) : publicTools.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
              No tools are currently available. Sign in to list the first tool!
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {publicTools.map((tool) => (
                <li
                  key={tool._id}
                  className="flex items-center justify-between px-4 py-3 text-sm"
                >
                  <span className="font-medium text-slate-900">{tool.name}</span>
                  <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                    {tool.category}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function AuthenticatedWorkspace() {
  const ensureUser = useMutation(api.users.ensureCurrentUser);
  const me = useQuery(api.users.getMe);

  const [tab, setTab] = useState<Tab>("browse");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    ensureUser().catch(() => {
      // Handled gracefully if identity is still initializing
    });
  }, [ensureUser]);

  const allTools = useQuery(
    api.tools.listAll,
    me ? { category: categoryFilter } : "skip"
  );
  const myListings = useQuery(api.tools.myListings, me ? {} : "skip");
  const myRequests = useQuery(api.loans.myRequests, me ? {} : "skip");
  const incomingRequests = useQuery(api.loans.incomingRequests, me ? {} : "skip");
  const adminLoans = useQuery(
    api.loans.listAllAdmin,
    me?.role === "admin" ? {} : "skip"
  );
  const adminUsers = useQuery(
    api.users.listUsersAdmin,
    me?.role === "admin" ? {} : "skip"
  );

  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const removeTool = useMutation(api.tools.remove);
  const requestBorrow = useMutation(api.loans.requestBorrow);
  const approveLoan = useMutation(api.loans.approve);
  const declineLoan = useMutation(api.loans.decline);
  const markReturned = useMutation(api.loans.markReturned);
  const setTrustedLender = useMutation(api.users.setTrustedLender);

  // Borrow modal/inline state
  const [borrowingToolId, setBorrowingToolId] = useState<Id<"tools"> | null>(null);
  const [startDate, setStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });

  // Create / Edit tool state
  const [editingToolId, setEditingToolId] = useState<Id<"tools"> | null>(null);
  const [toolName, setToolName] = useState("");
  const [toolCategory, setToolCategory] = useState("power-tools");
  const [toolCondition, setToolCondition] = useState("good");
  const [toolDescription, setToolDescription] = useState("");

  async function runAction(fn: () => Promise<unknown>) {
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Action failed.");
    }
  }

  async function handleSaveTool(e: React.FormEvent) {
    e.preventDefault();
    await runAction(async () => {
      if (editingToolId) {
        await updateTool({
          toolId: editingToolId,
          name: toolName,
          category: toolCategory,
          condition: toolCondition,
          description: toolDescription,
        });
      } else {
        await createTool({
          name: toolName,
          category: toolCategory,
          condition: toolCondition,
          description: toolDescription,
        });
      }
      setEditingToolId(null);
      setToolName("");
      setToolCategory("power-tools");
      setToolCondition("good");
      setToolDescription("");
    });
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Wrench className="h-6 w-6 text-slate-900" />
            <h1 className="text-2xl font-bold tracking-tight">LendLoop</h1>
            {me?.role === "admin" && (
              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
                Admin
              </span>
            )}
            {me?.trustedLender && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" /> Trusted Lender
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Borrow what you need. Lend what you don’t.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-sm text-slate-600">{me?.name}</span>
          <UserButton />
        </div>
      </header>

      <nav className="mt-6 flex flex-wrap gap-2">
        {(
          [
            { id: "browse", label: "Browse Tools" },
            { id: "my-listings", label: "My Listings" },
            { id: "my-requests", label: "My Requests" },
            { id: "incoming", label: "Incoming Requests" },
            ...(me?.role === "admin" ? [{ id: "admin", label: "Admin" }] : []),
          ] as Array<{ id: Tab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition cursor-pointer ${
              tab === item.id
                ? "bg-slate-900 text-white"
                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {errorMsg && (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* BROWSE TOOLS */}
      {tab === "browse" && (
        <section className="mt-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Neighborhood Tools</h2>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {allTools?.map((tool) => (
              <div
                key={tool._id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-slate-900">{tool.name}</h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        tool.isAvailable
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {tool.isAvailable ? "Available" : "Loaned out"}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      {tool.category}
                    </span>
                    <span>Condition: {tool.condition}</span>
                    <span>Owner: {tool.ownerName}</span>
                    {tool.trustedLender && (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                        <ShieldCheck className="h-3 w-3" /> Trusted Lender
                      </span>
                    )}
                  </div>
                  <p className="mt-3 text-sm text-slate-600">{tool.description}</p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100">
                  {tool.isOwner ? (
                    <span className="text-xs font-medium text-slate-400">
                      Your listing
                    </span>
                  ) : !tool.isAvailable ? (
                    <span className="text-xs font-medium text-slate-400">
                      Currently unavailable
                    </span>
                  ) : borrowingToolId === tool._id ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                          className="rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                        <input
                          type="date"
                          value={endDate}
                          onChange={(e) => setEndDate(e.target.value)}
                          className="rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={() =>
                            runAction(async () => {
                              await requestBorrow({
                                toolId: tool._id,
                                startDate,
                                endDate,
                              });
                              setBorrowingToolId(null);
                              setTab("my-requests");
                            })
                          }
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                        >
                          Send Request
                        </button>
                        <button
                          onClick={() => setBorrowingToolId(null)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => setBorrowingToolId(tool._id)}
                      className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                    >
                      Request to Borrow
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* MY LISTINGS */}
      {tab === "my-listings" && (
        <section className="mt-6 grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleSaveTool}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 h-fit"
          >
            <h2 className="font-semibold flex items-center gap-2">
              <Plus className="h-4 w-4" />
              {editingToolId ? "Edit Tool" : "List a Tool"}
            </h2>
            <input
              required
              placeholder="Tool name (e.g. Cordless Drill)"
              value={toolName}
              onChange={(e) => setToolName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={toolCategory}
              onChange={(e) => setToolCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {CATEGORIES.filter((c) => c.value !== "all").map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              value={toolCondition}
              onChange={(e) => setToolCondition(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  Condition: {c}
                </option>
              ))}
            </select>
            <textarea
              required
              rows={3}
              placeholder="Short description & pickup notes..."
              value={toolDescription}
              onChange={(e) => setToolDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
              >
                {editingToolId ? "Update Listing" : "Add Listing"}
              </button>
              {editingToolId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingToolId(null);
                    setToolName("");
                    setToolDescription("");
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-2 space-y-3">
            <h2 className="font-semibold">My Listings</h2>
            {myListings?.length === 0 && (
              <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-sm text-slate-500">
                You haven’t listed any tools yet.
              </p>
            )}
            {myListings?.map((tool) => (
              <div
                key={tool._id}
                className="flex items-start justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{tool.name}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                      {tool.category}
                    </span>
                    <span className="text-xs text-slate-500">
                      ({tool.condition})
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{tool.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setEditingToolId(tool._id);
                      setToolName(tool.name);
                      setToolCategory(tool.category);
                      setToolCondition(tool.condition);
                      setToolDescription(tool.description);
                    }}
                    className="rounded p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                    title="Edit"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => runAction(() => removeTool({ toolId: tool._id }))}
                    className="rounded p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* MY REQUESTS */}
      {tab === "my-requests" && (
        <section className="mt-6 space-y-3">
          <h2 className="font-semibold">My Borrow Requests</h2>
          {myRequests?.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-sm text-slate-500">
              You haven’t requested any tools yet.
            </p>
          )}
          {myRequests?.map((loan) => {
            const reminderText = formatRelativeTime(loan.lastReminderSentAt);
            return (
              <div
                key={loan._id}
                className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{loan.toolName}</span>
                    <StatusBadge status={loan.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Lender: {loan.lenderName} · Dates: {loan.startDate} → {loan.endDate}
                  </p>
                  {(reminderText || loan.lastAutomationSummary) && (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs text-indigo-700">
                      <Clock className="h-3 w-3" />
                      {reminderText ?? loan.lastAutomationSummary}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* INCOMING REQUESTS */}
      {tab === "incoming" && (
        <section className="mt-6 space-y-3">
          <h2 className="font-semibold">Incoming Borrow Requests</h2>
          {incomingRequests?.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-sm text-slate-500">
              No incoming requests yet.
            </p>
          )}
          {incomingRequests?.map((loan) => {
            const reminderText = formatRelativeTime(loan.lastReminderSentAt);
            return (
              <div
                key={loan._id}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{loan.toolName}</span>
                    <StatusBadge status={loan.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Borrower: {loan.borrowerName} · Dates: {loan.startDate} → {loan.endDate}
                  </p>
                  {(reminderText || loan.lastAutomationSummary) && (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs text-indigo-700">
                      <Clock className="h-3 w-3" />
                      {reminderText ?? loan.lastAutomationSummary}
                    </p>
                  )}
                </div>

                <div className="flex gap-2">
                  {loan.status === "pending" && (
                    <>
                      <button
                        onClick={() => runAction(() => approveLoan({ loanId: loan._id }))}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        onClick={() => runAction(() => declineLoan({ loanId: loan._id }))}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Decline
                      </button>
                    </>
                  )}
                  {loan.status === "approved" && (
                    <button
                      onClick={() => runAction(() => markReturned({ loanId: loan._id }))}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                    >
                      Mark Returned
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* ADMIN PANEL */}
      {tab === "admin" && me?.role === "admin" && (
        <section className="mt-6 space-y-8">
          <div>
            <h2 className="font-semibold mb-3">All Neighbors (Trusted Lender Control)</h2>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {adminUsers?.map((u) => (
                <div
                  key={u._id}
                  className="flex items-center justify-between px-4 py-3 text-sm"
                >
                  <div>
                    <span className="font-medium">{u.name}</span>{" "}
                    <span className="text-xs text-slate-500">({u.email})</span>
                  </div>
                  <button
                    onClick={() =>
                      runAction(() =>
                        setTrustedLender({
                          userId: u._id,
                          trustedLender: !u.trustedLender,
                        })
                      )
                    }
                    className={`rounded-lg px-3 py-1 text-xs font-medium cursor-pointer ${
                      u.trustedLender
                        ? "bg-emerald-100 text-emerald-800"
                        : "border border-slate-300 text-slate-700"
                    }`}
                  >
                    {u.trustedLender ? "Trusted Lender ✓" : "Mark Trusted Lender"}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h2 className="font-semibold mb-3">All Loans</h2>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {adminLoans?.map((loan) => (
                <div
                  key={loan._id}
                  className="flex items-center justify-between px-4 py-3 text-sm"
                >
                  <div>
                    <span className="font-medium">{loan.toolName}</span>{" "}
                    <span className="text-xs text-slate-500">
                      ({loan.borrowerName} → {loan.lenderName}) · {loan.startDate} to{" "}
                      {loan.endDate}
                    </span>
                  </div>
                  <StatusBadge status={loan.status} />
                </div>
              ))}
            </div>
          </div>

          <div>
            <h2 className="font-semibold mb-3">Moderate All Listings</h2>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {allTools?.map((tool) => (
                <div
                  key={tool._id}
                  className="flex items-center justify-between px-4 py-3 text-sm"
                >
                  <div>
                    <span className="font-medium">{tool.name}</span>{" "}
                    <span className="text-xs text-slate-500">
                      by {tool.ownerName} ({tool.category})
                    </span>
                  </div>
                  <button
                    onClick={() => runAction(() => removeTool({ toolId: tool._id }))}
                    className="rounded-lg border border-rose-300 px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    Remove Listing
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export function LendLoopApp() {
  return (
    <main className="min-h-screen bg-slate-50">
      <Unauthenticated>
        <PublicBoard />
      </Unauthenticated>
      <Authenticated>
        <AuthenticatedWorkspace />
      </Authenticated>
    </main>
  );
}
