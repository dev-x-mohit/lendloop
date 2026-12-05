import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireUser } from "./rbac";

export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_availability", (q) => q.eq("isAvailable", true))
      .collect();

    return tools.map((tool) => ({
      _id: tool._id,
      name: tool.name,
      category: tool.category,
    }));
  },
});

export const listAll = query({
  args: {
    category: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const currentUser = await requireUser(ctx);

    const tools =
      args.category && args.category !== "all"
        ? await ctx.db
            .query("tools")
            .withIndex("by_category", (q) => q.eq("category", args.category!))
            .collect()
        : await ctx.db.query("tools").collect();

    const ownerCache = new Map<string, { name: string; trustedLender: boolean }>();

    const enriched = await Promise.all(
      tools.map(async (tool) => {
        const key = tool.ownerId as string;
        if (!ownerCache.has(key)) {
          const owner = await ctx.db.get(tool.ownerId);
          ownerCache.set(key, {
            name: owner?.name ?? "Neighbor",
            trustedLender: owner?.trustedLender ?? false,
          });
        }
        const ownerInfo = ownerCache.get(key)!;
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          isAvailable: tool.isAvailable,
          ownerId: tool.ownerId,
          ownerName: ownerInfo.name,
          trustedLender: ownerInfo.trustedLender,
          isOwner: tool.ownerId === currentUser._id,
          createdAt: tool.createdAt,
        };
      })
    );

    return enriched.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const myListings = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();
    return tools.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const name = args.name.trim();
    const description = args.description.trim();

    if (name.length < 2 || name.length > 80) {
      throw new Error("Tool name must be between 2 and 80 characters.");
    }
    if (description.length < 4 || description.length > 500) {
      throw new Error("Description must be between 4 and 500 characters.");
    }

    const now = Date.now();
    return await ctx.db.insert("tools", {
      ownerId: user._id,
      name,
      category: args.category.trim(),
      condition: args.condition.trim(),
      description,
      isAvailable: true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found.");
    }
    if (tool.ownerId !== user._id) {
      throw new Error("Forbidden: you can only edit your own listings.");
    }

    await ctx.db.patch(args.toolId, {
      name: args.name.trim(),
      category: args.category.trim(),
      condition: args.condition.trim(),
      description: args.description.trim(),
      updatedAt: Date.now(),
    });
    return { ok: true };
  },
});

export const remove = mutation({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found.");
    }

    const isOwner = tool.ownerId === user._id;
    const isAdmin = user.role === "admin";
    if (!isOwner && !isAdmin) {
      throw new Error("Forbidden: only the owner or an admin can delete this listing.");
    }

    const activeLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", args.toolId))
      .collect();

    if (activeLoans.some((l) => l.status === "approved")) {
      throw new Error("Cannot delete a tool while it is currently loaned out.");
    }

    await ctx.db.delete(args.toolId);
    return { ok: true };
  },
});
