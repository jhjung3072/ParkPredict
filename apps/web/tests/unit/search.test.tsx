import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { amount } from "@/entities/parking-lot/model";
import { criteriaSearch, parseCriteria, queryParams } from "@/entities/parking-lot/search";
import { makeWorkspaceStore } from "@/features/parking-selection/store";
import { SearchForm } from "@/features/parking-search/search-form";
import { DetailContent } from "@/widgets/parking-explorer/parking-detail";
import { alpha, beta, fixtureDetail } from "../fixtures/parking";

describe("검색 조건", () => {
  it("잘못된·중복 값과 거리 정렬을 제거한다", () => {
    expect(parseCriteria(new URLSearchParams("name=a&name=b&minSpaces=-1&validLocation=maybe&sort=distance&mode=radius"))).toEqual({});
  });

  it("공유 조건의 공백을 정리하고 false와 0을 보존한다", () => {
    const parsed = parseCriteria(new URLSearchParams("address=%20서울%20&sort=spaces&validLocation=false&minSpaces=0"));
    expect(parsed).toEqual({ address: "서울", minSpaces: 0, validLocation: false, sort: "spaces" });
    expect(parseCriteria(new URLSearchParams(criteriaSearch(parsed)))).toEqual(parsed);
  });

  it("커서는 같은 조건의 요청에만 별도 전달한다", () => {
    expect(queryParams({ name: "서울" }, "opaque-token")).toEqual({ name: "서울", limit: 20, cursor: "opaque-token" });
    expect(queryParams({ name: "제주" })).not.toHaveProperty("cursor");
  });

  it("키와 자료를 함께 저장하지 않는 UI 상태에서 선택·패널을 갱신한다", () => {
    const store = makeWorkspaceStore();
    store.getState().toggle("right");
    store.getState().select({ id: alpha.id, scope: "name=x" });
    expect(store.getState()).toMatchObject({ rightOpen: true, selected: { id: alpha.id, scope: "name=x" } });
    store.getState().select(null);
    expect(store.getState().selected).toBeNull();
  });

  it("주소, 유무료 필터 및 초기화를 입력받는다", async () => {
    const user = userEvent.setup();
    const apply = vi.fn();
    render(<SearchForm criteria={{ ownership: "PUBLIC" }} onApply={apply} />);
    await user.selectOptions(screen.getByLabelText("검색 기준"), "address");
    await user.type(screen.getByRole("textbox", { name: "주차장 검색어" }), "제주");
    await user.click(screen.getByText("필터", { exact: false, selector: "summary" }));
    await user.selectOptions(screen.getByLabelText("요금 구분"), "FREE");
    await user.click(screen.getByRole("button", { name: "필터 적용" }));
    expect(apply).toHaveBeenCalledWith({ address: "제주", ownership: "PUBLIC", feeType: "FREE" });
    await user.click(screen.getByRole("button", { name: "검색 초기화" }));
    expect(apply).toHaveBeenLastCalledWith({});
  });

  it("결측 좌표와 0면 및 0원을 상세에서 구분한다", () => {
    render(<DetailContent lot={fixtureDetail(beta)} />);
    expect(screen.getByText("0면")).toBeVisible();
    expect(screen.getByText("30분 · 0원")).toBeVisible();
    expect(screen.getAllByText("좌표 미제공")).toHaveLength(2);
    expect(amount(null, "원")).toBe("미제공");
  });
});
