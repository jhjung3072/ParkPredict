"use client";

import { useEffect, useRef, useState } from "react";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryRecommendations, type Preference, type RecommendationInput } from "@/entities/parking-lot/recommendation";
import { startInteraction } from "@/shared/api/interaction-events";

export function useParkingRecommendation(input?: RecommendationInput, scope?: string) {
  const identity = input ? JSON.stringify([scope, input]) : "";
  const [committed, setCommitted] = useState<{ identity: string; preference: Preference }>();
  const [expired, setExpired] = useState("");
  const client = useQueryClient();
  const generation = useRef(0);
  const lastPreset = useRef("");
  useEffect(() => () => { generation.current++; }, [identity]);
  const active = committed?.identity === identity && input ? committed.preference : undefined;
  const options = (preference?: Preference) => queryOptions({
    queryKey: ["parking", "recommendation", preference ? identity : "", preference] as const,
    queryFn: ({ signal }) => {
      if (!input || !preference) throw new Error("No recommendation intent");
      return queryRecommendations(input, preference, signal);
    },
    retry: false, staleTime: Infinity, gcTime: 120_000,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  const query = useQuery({ ...options(active), enabled: false });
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
      const current = ++generation.current;
      const { mode, weights } = preference;
      const presetKey = JSON.stringify(preference);
      if (presetKey !== lastPreset.current) {
        lastPreset.current = presetKey;
        startInteraction("RECOMMENDATION_PRESET_CONFIRMED")({ preset: mode, weights });
      }
      const emit = startInteraction("RECOMMENDATION_EXECUTED");
      if (active && JSON.stringify(active) !== presetKey) {
        void client.cancelQueries({ queryKey: options(active).queryKey, exact: true });
      }
      setCommitted({ identity, preference });
      void client.fetchQuery({ ...options(preference), staleTime: 0 }).then(result => {
        if (current !== generation.current) return;
        emit({ preset: mode, weights, criteria: [...new Set(result.groups.flatMap(group =>
          group.items.flatMap(item => item.breakdown.map(part => part.criterion))))].sort(),
        evaluatedCount: result.evaluatedCount, rankedCount: result.rankedCount,
        reviewCount: result.reviewCount, excludedCount: result.excludedCount });
      }).catch(() => undefined);
    },
  };
}
