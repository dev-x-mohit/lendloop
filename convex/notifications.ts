import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { signHmacPayload } from "./security";

export const dispatchLoanWebhook = internalAction({
  args: {
    loanId: v.id("loans"),
    event: v.string(),
    toolName: v.string(),
    status: v.string(),
    startDate: v.string(),
    endDate: v.string(),
    recipientName: v.string(),
    recipientEmail: v.string(),
    actorName: v.string(),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const webhookUrl = process.env.N8N_REQUEST_WEBHOOK_URL;
    const secret = process.env.N8N_WEBHOOK_SECRET;

    if (!webhookUrl || !secret) {
      await ctx.runMutation(internal.loans.recordAutomationEvent, {
        loanId: args.loanId,
        eventType: "request_notification",
        idempotencyKey: args.idempotencyKey,
        summary: `n8n skipped (env not configured) for status: ${args.status}`,
      });
      return;
    }

    const payload = JSON.stringify({
      event: args.event,
      loanId: args.loanId,
      toolName: args.toolName,
      status: args.status,
      startDate: args.startDate,
      endDate: args.endDate,
      recipientName: args.recipientName,
      recipientEmail: args.recipientEmail,
      actorName: args.actorName,
      idempotencyKey: args.idempotencyKey,
    });

    const timestamp = Date.now().toString();
    const signature = await signHmacPayload(secret, timestamp, payload);

    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LendLoop-Timestamp": timestamp,
          "X-LendLoop-Signature": signature,
        },
        body: payload,
      });

      if (!response.ok) {
        throw new Error(`n8n responded with HTTP ${response.status}`);
      }

      await ctx.runMutation(internal.loans.recordAutomationEvent, {
        loanId: args.loanId,
        eventType: "request_notification",
        idempotencyKey: args.idempotencyKey,
        summary: `Notification sent via n8n (${args.status})`,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Unknown webhook error";
      await ctx.runMutation(internal.loans.recordAutomationEvent, {
        loanId: args.loanId,
        eventType: "workflow_error",
        idempotencyKey: `${args.idempotencyKey}:err`,
        summary: `n8n notification failed: ${msg}`,
      });
    }
  },
});
