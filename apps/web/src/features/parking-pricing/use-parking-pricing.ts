"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { emptyFees, estimateFees, feeLimit, feeTermsKey, type FeeTerms } from "@/entities/parking-lot/pricing";
import type { ParkingLot } from "@/entities/parking-lot/model";

export function useParkingPricing(scope: string, rows: ParkingLot[], terms?: FeeTerms) {
  const ids = useMemo(() => rows.slice(0, feeLimit).map(({ id }) => id).sort(), [rows]);
  const query = useQuery({
    queryKey: ["parking", "fee", scope, feeTermsKey(terms), ids],
    queryFn: ({ signal }) => {
      if (!terms) throw new Error("No committed parking session");
      return estimateFees(terms, ids, signal);
    },
    enabled: Boolean(terms && ids.length), refetchOnWindowFocus: false, refetchOnReconnect: false,
    staleTime: 120_000, retry: false,
  });
  const { data } = query;
  const byId = useMemo(() => data ? new Map(data.map((item) => [item.id, item])) : emptyFees, [data]);
  return { byId, count: ids.length, loading: query.isFetching, failed: query.isError, retry: () => void query.refetch() };
}
