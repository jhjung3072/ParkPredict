"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { retryParking } from "@/entities/parking-lot/api";
import { WorkspaceProvider } from "@/features/parking-selection/store";
import { ThemeProvider, type Theme } from "@/features/theme-switch/theme";
import { TooltipProvider } from "@/shared/ui/tooltip";

export function Providers({ initialTheme, children }: { initialTheme: Theme; children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: {
    staleTime: 60_000, gcTime: 300_000, retry: retryParking, retryDelay: 450,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
  } } }));
  return <ThemeProvider initial={initialTheme}><QueryClientProvider client={queryClient}>
    <WorkspaceProvider><TooltipProvider>{children}</TooltipProvider></WorkspaceProvider>
  </QueryClientProvider></ThemeProvider>;
}
