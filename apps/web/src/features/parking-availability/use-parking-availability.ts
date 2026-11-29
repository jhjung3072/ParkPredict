"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { availabilityLimit, availabilityQuery, displayAvailability, emptyAvailability } from "@/entities/parking-lot/availability";
import type { ParkingLot } from "@/entities/parking-lot/model";

export function useParkingAvailability(scope: string, rows: ParkingLot[]) {
  const ids = useMemo(() => rows.slice(0, availabilityLimit).map(({ id }) => id).sort(), [rows]);
  const query = useQuery({
    queryKey: ["parking", "availability", scope, ids],
    queryFn: ({ signal }) => availabilityQuery(ids, signal),
    enabled: false,
    refetchOnWindowFocus: false, refetchOnReconnect: false, refetchOnMount: false, retry: false,
    staleTime: Infinity, gcTime: 0,
  });
  const { data, dataUpdatedAt, isError } = query;
  const [tick, setTick] = useState(0);
  const serverTime = data ? Date.parse(data.queriedAt) : 0;
  const asOf = serverTime + Math.max(0, tick - dataUpdatedAt);

  useEffect(() => {
    if (!data) return;
    const now = serverTime + Math.max(0, Date.now() - dataUpdatedAt);
    const next = data.items.flatMap((item) => [item.freshUntil, item.usableUntil])
      .filter((value): value is string => Boolean(value))
      .map(Date.parse).filter((value) => value > asOf).sort((a, b) => a - b)[0];
    const update = () => setTick(Date.now());
    const timeout = next === undefined ? undefined : window.setTimeout(update, Math.max(1, next - now));
    document.addEventListener("visibilitychange", update);
    return () => {
      if (timeout !== undefined) window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", update);
    };
  }, [data, serverTime, dataUpdatedAt, asOf]);

  const byId = useMemo(() => data
    ? new Map(data.items.map((item) => [item.id, displayAvailability(item, asOf, isError)]))
    : emptyAvailability, [data, asOf, isError]);

  return {
    byId, requestedCount: ids.length, pending: query.isFetching, issue: data?.issue,
    failed: query.isError, queriedAt: data?.queriedAt,
    request() {
      if (ids.length > 0 && !query.isFetching) void query.refetch({ cancelRefetch: false });
    },
  };
}
