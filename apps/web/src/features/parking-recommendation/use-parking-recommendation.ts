"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryRecommendations, type Preference, type RecommendationInput } from "@/entities/parking-lot/recommendation";

export function useParkingRecommendation(input?: RecommendationInput, scope?: string) {
  const identity = input ? JSON.stringify([scope, input]) : "";
  const [committed, setCommitted] = useState<{ identity: string; preference: Preference }>();
  const [expired, setExpired] = useState("");
  const active = committed?.identity === identity && input ? committed.preference : undefined;
  const query = useQuery({
    queryKey: ["parking", "recommendation", active ? identity : "", active],
    queryFn: ({ signal }) => queryRecommendations(input!, active!, signal),
    enabled: Boolean(active), retry: false, staleTime: Infinity, gcTime: 120_000,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  const data = active ? query.data : undefined;
  const receivedAt = query.dataUpdatedAt;
  useEffect(() => {
    if (!data) return;
    const deadline = Math.min(...data.groups.flatMap(group => group.items.flatMap(({ availability }) =>
      (availability?.freshness === "FRESH" ? [availability.freshUntil, availability.usableUntil] : [availability?.usableUntil])
        .flatMap(stamp => stamp ? [Date.parse(stamp)] : []))));
    if (!Number.isFinite(deadline)) return;
    const delay = deadline - Date.parse(data.evaluatedAt) - Math.max(0, Date.now() - receivedAt);
    const timer = window.setTimeout(() => setExpired(data.evaluatedAt), Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [data, receivedAt]);
  const requiresRefresh = Boolean(data && expired === data.evaluatedAt);
  return {
    data: requiresRefresh ? undefined : data, preference: active, pending: Boolean(active) && query.isFetching,
    failed: Boolean(active) && query.isError, changedScope: Boolean(committed && !active), requiresRefresh,
    run(preference: Preference) {
      if (!input) return;
      if (active && JSON.stringify(active) === JSON.stringify(preference)) void query.refetch();
      else setCommitted({ identity, preference });
    },
  };
}
