"use client";

import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import { emptyFees, estimateFees, feeLimit, feeTermsKey, type FeeTerms } from "@/entities/parking-lot/pricing";
import type { ParkingLot } from "@/entities/parking-lot/model";
import { startInteraction } from "@/shared/api/interaction-events";

function durationBand(minutes: number) {
  if (minutes <= 30) return "UP_TO_30_MIN";
  if (minutes <= 60) return "UP_TO_1_HOUR";
  if (minutes <= 120) return "UP_TO_2_HOURS";
  if (minutes <= 240) return "UP_TO_4_HOURS";
  return "OVER_4_HOURS";
}

export function useParkingPricing(scope: string, rows: ParkingLot[], terms?: FeeTerms) {
  const ids = useMemo(() => rows.slice(0, feeLimit).map(({ id }) => id).sort(), [rows]);
  const client = useQueryClient();
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, [scope]);
  const options = (conditions?: FeeTerms) => queryOptions({
    queryKey: ["parking", "fee", scope, feeTermsKey(conditions), ids] as const,
    queryFn: ({ signal }) => {
      if (!conditions) throw new Error("No committed parking session");
      return estimateFees(conditions, ids, signal);
    },
    enabled: Boolean(conditions && ids.length), refetchOnWindowFocus: false, refetchOnReconnect: false,
    staleTime: 120_000, retry: false,
  });
  const query = useQuery(options(terms));
  const { data } = query;
  const byId = useMemo(() => data ? new Map(data.map((item) => [item.id, item])) : emptyFees, [data]);
  return {
    byId, count: ids.length, loading: query.isFetching, failed: query.isError, retry: () => void query.refetch(),
    cancelIntent() { generation.current++; },
    confirm(conditions: FeeTerms) {
      const current = ++generation.current;
      if (!ids.length) return;
      const emit = startInteraction("FEE_ESTIMATED");
      const confirmed = options(conditions);
      const staleTime = feeTermsKey(conditions) === feeTermsKey(terms) ? 0 : confirmed.staleTime;
      void client.fetchQuery({ ...confirmed, staleTime }).then(items => {
        if (current !== generation.current) return;
        emit({ durationBand: durationBand(conditions.durationMinutes), targetCount: ids.length,
          calculatedCount: items.filter(item => item.status === "ESTIMATED" || item.status === "FREE").length });
      }).catch(() => undefined);
    },
  };
}
