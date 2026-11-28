import type { ParkingDetail, ParkingLot, ParkingPage } from "@/entities/parking-lot/model";

export const alpha: ParkingLot = {
  id: "00000000-0000-4000-8000-000000000001", name: "가람 공영주차장", roadAddress: "서울특별시 중구 세종대로 1",
  lotAddress: null, ownership: "PUBLIC", lotType: "OFF_STREET", totalSpaces: 42, feeType: "PAID",
  longitude: 126.977, latitude: 37.56, locationStatus: "VALID", distanceM: null,
};
export const beta: ParkingLot = {
  ...alpha, id: "00000000-0000-4000-8000-000000000002", name: "나루 무료주차장",
  totalSpaces: 0, feeType: "FREE", longitude: null, latitude: null, locationStatus: "MISSING",
};
export const extra: ParkingLot = { ...alpha, id: "00000000-0000-4000-8000-000000000003", name: "추가 주차장" };

export function fixturePage(items: ParkingLot[], nextCursor: string | null = null): ParkingPage {
  return { items, nextCursor, truncated: false };
}

export function fixtureDetail(lot: ParkingLot): ParkingDetail {
  return { ...lot, sourceCode: "kr-standard-15012896", referenceDate: "2026-01-01",
    feeTerms: { basicWon: lot.totalSpaces === 0 ? 0 : 1000, basicMinutes: 30 },
    operatingHours: { weekdayOpen: "09:00", weekdayClose: "18:00" }, managerName: "합성 검증기관" };
}
