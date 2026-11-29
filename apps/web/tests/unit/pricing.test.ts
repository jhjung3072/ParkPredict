import { describe, expect, it } from "vitest";
import { departureStamp, feeLabel, parseFeeTerms, readFeeTerms } from "@/entities/parking-lot/pricing";
import { feeBatch, pricingRows } from "../fixtures/pricing";

describe("확정 주차 조건", () => {
  it.each([
    ["2026-02-29", "08:30", "60"], ["2026-12-01", "24:00", "60"],
    ["2026-12-01", "08:30", "0"], ["2026-12-01", "08:30", "1441"], ["2026-12-01", "08:30", "1.5"],
  ])("잘못된 입력을 거절한다 (%s %s %s)", (date, time, minutes) => {
    expect(parseFeeTerms(date, time, minutes)).toBeUndefined();
  });

  it("URL 조건과 날짜가 넘어가는 KST 체류를 해석한다", () => {
    const params = new URLSearchParams({ feeArrival: "2028-02-29T23:40", feeMinutes: "60" });
    const terms = readFeeTerms(params)!;
    expect(terms).toEqual({ arrivalLocal: "2028-02-29T23:40", durationMinutes: 60 });
    expect(departureStamp(terms)).toBe("2028-02-29T15:40:00.000Z");
    params.append("feeMinutes", "120");
    expect(readFeeTerms(params)).toBeUndefined();
  });

  it("무료와 계산 불가, 미계산 상태를 구분한다", () => {
    const { items } = feeBatch({ ids: pricingRows.map(({ id }) => id), arrivalAt: "2026-12-01T11:00:00+09:00", durationMinutes: 60 });
    expect(items.map(feeLabel)).toEqual(["1,900원", "무료", "계산 불가"]);
    expect(feeLabel(undefined)).toBe("미계산");
  });
});
