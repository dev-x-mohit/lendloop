import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { verifyHmacRequest } from "./security";

const http = httpRouter();

/**
 * GET /api/overdue-loans
 * Called by the daily n8n Overdue Reminders workflow.
 * Protected by HMAC-SHA256 signature over "GET:/api/overdue-loans".
 */
http.route({
  path: "/api/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!secret) {
      return new Response(
        JSON.stringify({ error: "Server webhook secret not configured" }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    const verification = await verifyHmacRequest({
      secret,
      timestampHeader: request.headers.get("X-LendLoop-Timestamp"),
      signatureHeader: request.headers.get("X-LendLoop-Signature"),
      rawBody: "GET:/api/overdue-loans",
    });

    if (!verification.valid) {
      return new Response(JSON.stringify({ error: verification.reason }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const loans = await ctx.runQuery(internal.loans.getOverdueLoansInternal, {
      todayIso,
    });

    return new Response(JSON.stringify({ todayIso, loans }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

/**
 * POST /api/overdue-reminders/ack
 * Called by n8n after sending an overdue reminder.
 * Protected by HMAC-SHA256 signature over the raw JSON body and idempotencyKey.
 */
http.route({
  path: "/api/overdue-reminders/ack",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.N8N_WEBHOOK_SECRET;
    if (!secret) {
      return new Response(
        JSON.stringify({ error: "Server webhook secret not configured" }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    const rawBody = await request.text();
    const verification = await verifyHmacRequest({
      secret,
      timestampHeader: request.headers.get("X-LendLoop-Timestamp"),
      signatureHeader: request.headers.get("X-LendLoop-Signature"),
      rawBody,
    });

    if (!verification.valid) {
      return new Response(JSON.stringify({ error: verification.reason }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    let parsed: { loanId?: string; idempotencyKey?: string };
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (!parsed.loanId || !parsed.idempotencyKey) {
      return new Response(
        JSON.stringify({ error: "loanId and idempotencyKey are required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const result = await ctx.runMutation(
      internal.loans.ackOverdueReminderInternal,
      {
        loanId: parsed.loanId as Id<"loans">,
        idempotencyKey: parsed.idempotencyKey,
        sentAt: Date.now(),
      }
    );

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }),
});

export default http;
