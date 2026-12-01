"use client";

import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ParkingRequestError, retryParking } from "@/entities/parking-lot/api";
import { WorkspaceProvider } from "@/features/parking-selection/store";
import { ThemeProvider, type Theme } from "@/features/theme-switch/theme";
import { TooltipProvider } from "@/shared/ui/tooltip";
import type { MapPreference } from "@/shared/lib/map-preference";
import { breadcrumb, browserError } from "@/shared/telemetry/browser";

export function Providers({ initialTheme, initialMapPreference, children }: {
  initialTheme: Theme; initialMapPreference: MapPreference; children: ReactNode;
}) {
  const [queryClient] = useState(() => new QueryClient({
    queryCache: new QueryCache({
      onError: error => {
        if (error?.name === "AbortError") return;
        breadcrumb("api-final");
        if (error instanceof ParkingRequestError && error.kind !== "http") browserError(error, "api-final");
      },
    }), defaultOptions: { queries: {
    staleTime: 60_000, gcTime: 300_000, retry: retryParking, retryDelay: 450,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
  } } }));
  return <ThemeProvider initial={initialTheme}><QueryClientProvider client={queryClient}>
    <WorkspaceProvider initialMapPreference={initialMapPreference}><TooltipProvider>{children}</TooltipProvider></WorkspaceProvider>
  </QueryClientProvider></ThemeProvider>;
}
