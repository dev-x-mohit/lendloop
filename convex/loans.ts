import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { requireAdmin, requireUser } from "./rbac";

function isValidIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export const requestBorrow = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, args) => {
    const borrower = await requireUser(ctx);

    if (!isValidIsoDate(args.startDate) || !isValidIsoDate(args.endDate)) {
      throw new Error("Dates must be in YYYY-MM-DD format.");
    }
    if (args.endDate < args.startDate) {
      throw new Error("Return date must be on or after start date.");
    }

    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found.");
    }
    if (tool.ownerId === borrower._id) {
      throw new Error("You cannot borrow your own tool.");
    }
    if (!tool.isAvailable) {
      throw new Error("This tool is currently unavailable.");
    }

    const lender = await ctx.db.get(tool.ownerId);
    if (!lender) {
      throw new Error("Tool owner not found.");
    }

    const now = Date.now();
    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      lenderId: lender._id,
      borrowerId: borrower._id,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      lastAutomationSummary: "Request created — queuing n8n notification",
      createdAt: now,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.notifications.dispatchLoanWebhook, {
      loanId,
      event: "loan.requested",
      toolName: tool.name,
      status: "pending",
      startDate: args.startDate,
      endDate: args.endDate,
      recipientName: lender.name,
      recipientEmail: lender.email,
      actorName: borrower.name,
      idempotencyKey: `${loanId}:pending:${now}`,
    });

    return loanId;
  },
});

export const approve = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const lender = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new Error("Loan not found.");
    if (loan.lenderId !== lender._id) {
      throw new Error("Forbidden: only the tool owner can approve requests.");
    }
    if (loan.status !== "pending") {
      throw new Error("Only pending requests can be approved.");
    }

    const tool = await ctx.db.get(loan.toolId);
    if (!tool || !tool.isAvailable) {
      throw new Error("Tool is no longer available.");
    }

    const borrower = await ctx.db.get(loan.borrowerId);
    const now = Date.now();

    await ctx.db.patch(loan._id, {
      status: "approved",
      lastAutomationSummary: "Approved — queuing n8n notification",
      updatedAt: now,
    });
    await ctx.db.patch(tool._id, {
      isAvailable: false,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.notifications.dispatchLoanWebhook, {
      loanId: loan._id,
      event: "loan.approved",
      toolName: tool.name,
      status: "approved",
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipientName: borrower?.name ?? "Neighbor",
      recipientEmail: borrower?.email ?? "",
      actorName: lender.name,
      idempotencyKey: `${loan._id}:approved:${now}`,
    });

    return { ok: true };
  },
});

export const decline = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const lender = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new Error("Loan not found.");
    if (loan.lenderId !== lender._id) {
      throw new Error("Forbidden: only the tool owner can decline requests.");
    }
    if (loan.status !== "pending") {
      throw new Error("Only pending requests can be declined.");
    }

    const tool = await ctx.db.get(loan.toolId);
    const borrower = await ctx.db.get(loan.borrowerId);
    const now = Date.now();

    await ctx.db.patch(loan._id, {
      status: "declined",
      lastAutomationSummary: "Declined — queuing n8n notification",
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.notifications.dispatchLoanWebhook, {
      loanId: loan._id,
      event: "loan.declined",
      toolName: tool?.name ?? "Tool",
      status: "declined",
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipientName: borrower?.name ?? "Neighbor",
      recipientEmail: borrower?.email ?? "",
      actorName: lender.name,
      idempotencyKey: `${loan._id}:declined:${now}`,
    });

    return { ok: true };
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const lender = await requireUser(ctx);
    const loan = await ctx.db.get(args.loanId);
    if (!loan) throw new Error("Loan not found.");
    if (loan.lenderId !== lender._id) {
      throw new Error("Forbidden: only the tool owner can mark a loan returned.");
    }
    if (loan.status !== "approved") {
      throw new Error("Only active approved loans can be marked returned.");
    }

    const tool = await ctx.db.get(loan.toolId);
    const borrower = await ctx.db.get(loan.borrowerId);
    const now = Date.now();

    await ctx.db.patch(loan._id, {
      status: "returned",
      lastAutomationSummary: "Returned — queuing n8n confirmation",
      updatedAt: now,
    });

    if (tool) {
      await ctx.db.patch(tool._id, {
        isAvailable: true,
        updatedAt: now,
      });
    }

    await ctx.scheduler.runAfter(0, internal.notifications.dispatchLoanWebhook, {
      loanId: loan._id,
      event: "loan.returned",
      toolName: tool?.name ?? "Tool",
      status: "returned",
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipientName: borrower?.name ?? "Neighbor",
      recipientEmail: borrower?.email ?? "",
      actorName: lender.name,
      idempotencyKey: `${loan._id}:returned:${now}`,
    });

    return { ok: true };
  },
});

async function hydrateLoans(
  ctx: Parameters<typeof requireUser>[0],
  loans: Array<{
    _id: any;
    toolId: any;
    lenderId: any;
    borrowerId: any;
    startDate: string;
    endDate: string;
    status: "pending" | "approved" | "declined" | "returned";
    lastReminderSentAt?: number;
    lastAutomationSummary?: string;
    createdAt: number;
  }>
) {
  return await Promise.all(
    loans
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(async (loan) => {
        const [tool, lender, borrower] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.lenderId),
          ctx.db.get(loan.borrowerId),
        ]);
        return {
          _id: loan._id,
          toolId: loan.toolId,
          toolName: (tool as any)?.name ?? "Removed tool",
          toolCategory: (tool as any)?.category ?? "other",
          lenderName: (lender as any)?.name ?? "Neighbor",
          lenderTrusted: (lender as any)?.trustedLender ?? false,
          borrowerName: (borrower as any)?.name ?? "Neighbor",
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          lastReminderSentAt: loan.lastReminderSentAt,
          lastAutomationSummary: loan.lastAutomationSummary,
          createdAt: loan.createdAt,
        };
      })
  );
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .collect();
    return await hydrateLoans(ctx, loans);
  },
});

export const incomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
      .collect();
    return await hydrateLoans(ctx, loans);
  },
});

export const listAllAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").collect();
    return await hydrateLoans(ctx, loans);
  },
});

export const recordAutomationEvent = internalMutation({
  args: {
    loanId: v.id("loans"),
    eventType: v.union(
      v.literal("request_notification"),
      v.literal("overdue_reminder"),
      v.literal("workflow_error")
    ),
    idempotencyKey: v.string(),
    summary: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey)
      )
      .unique();

    if (existing) {
      return { deduplicated: true };
    }

    await ctx.db.insert("automationEvents", {
      loanId: args.loanId,
      eventType: args.eventType,
      idempotencyKey: args.idempotencyKey,
      summary: args.summary,
      createdAt: Date.now(),
    });

    await ctx.db.patch(args.loanId, {
      lastAutomationSummary: args.summary,
      updatedAt: Date.now(),
    });

    return { deduplicated: false };
  },
});

export const getOverdueLoansInternal = internalQuery({
  args: {
    todayIso: v.string(),
  },
  handler: async (ctx, args) => {
    const approvedLoans = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();

    const overdue = approvedLoans.filter((l) => l.endDate < args.todayIso);

    return await Promise.all(
      overdue.map(async (loan) => {
        const [tool, borrower] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.borrowerId),
        ]);
        return {
          loanId: loan._id,
          toolName: tool?.name ?? "Borrowed tool",
          endDate: loan.endDate,
          borrowerName: borrower?.name ?? "Neighbor",
          borrowerEmail: borrower?.email ?? "",
          idempotencyKey: `overdue:${loan._id}:${args.todayIso}`,
        };
      })
    );
  },
});

export const ackOverdueReminderInternal = internalMutation({
  args: {
    loanId: v.id("loans"),
    idempotencyKey: v.string(),
    sentAt: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey)
      )
      .unique();

    if (existing) {
      return { ok: true, deduplicated: true };
    }

    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new Error("Loan not found.");
    }

    const summary = `Overdue reminder sent (${new Date(args.sentAt).toISOString().slice(0, 10)})`;

    await ctx.db.insert("automationEvents", {
      loanId: args.loanId,
      eventType: "overdue_reminder",
      idempotencyKey: args.idempotencyKey,
      summary,
      createdAt: args.sentAt,
    });

    await ctx.db.patch(args.loanId, {
      lastReminderSentAt: args.sentAt,
      lastAutomationSummary: summary,
      updatedAt: args.sentAt,
    });

    return { ok: true, deduplicated: false };
  },
});
