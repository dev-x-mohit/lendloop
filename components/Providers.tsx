"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexReactClient } from "convex/react";
import { ReactNode } from "react";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
const convex = convexUrl ? new ConvexReactClient(convexUrl) : null;

export function Providers({ children }: { children: ReactNode }) {
  if (!convex) {
    return (
      <ClerkProvider>
        <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-6">
          <div className="max-w-md rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
            <p className="font-semibold mb-1">Convex URL not configured</p>
            <p>
              Set <code className="font-mono">NEXT_PUBLIC_CONVEX_URL</code> and{" "}
              <code className="font-mono">NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> in{" "}
              <code className="font-mono">.env.local</code>, then run{" "}
              <code className="font-mono">npx convex dev</code>.
            </p>
          </div>
        </div>
      </ClerkProvider>
    );
  }

  return (
    <ClerkProvider>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}
