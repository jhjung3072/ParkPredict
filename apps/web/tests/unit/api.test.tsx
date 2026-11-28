import { QueryClient, QueryClientProvider, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { detailOptions, errorMessage, listOptions, parkingKeys, ParkingRequestError } from "@/entities/parking-lot/api";
import { alpha, beta, extra, fixtureDetail, fixturePage } from "../fixtures/parking";

const endpoint = "http://localhost:3319/api/v1/parking-lots";
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function Harness({ name = "", id = null }: { name?: string; id?: string | null }) {
  const list = useInfiniteQuery(listOptions(name ? { name } : {}));
  const detail = useQuery(detailOptions(id));
  return <><div role="status">{list.isPending ? "조회 중" : list.isError ? errorMessage(list.error) :
    list.data.pages.flatMap((page) => page.items).map((item) => item.name).join(",") || "결과 없음"}</div>
    <button onClick={() => void list.fetchNextPage()}>추가</button>
    <p aria-label="선택 정보">{id ? detail.data?.name ?? "상세 로딩" : ""}</p></>;
}

function setup(initial: { name?: string; id?: string }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const element = (props: typeof initial) => <QueryClientProvider client={client}><Harness {...props} /></QueryClientProvider>;
  const { rerender } = render(element(initial));
  return (props: typeof initial) => rerender(element(props));
}

it("요청 키를 조건별로 분리하고 오류 종류를 표시한다", () => {
  expect(parkingKeys.list({ name: "서울" })).not.toEqual(parkingKeys.list({ name: "제주" }));
  expect(errorMessage(new ParkingRequestError("network"))).toMatch(/네트워크/);
  expect(errorMessage(new ParkingRequestError("http", 409))).toMatch(/첫 페이지/);
});

it("요청을 취소하고 역순 응답에서 최신 검색만 표시한다", async () => {
  const oldRequest = Promise.withResolvers<void>();
  const canceled = Promise.withResolvers<void>();
  server.use(http.get(endpoint, async ({ request }) => {
    if (new URL(request.url).searchParams.get("name") === "old") {
      request.signal.addEventListener("abort", () => canceled.resolve());
      oldRequest.resolve();
      await delay(180);
      return HttpResponse.json(fixturePage([alpha]));
    }
    return HttpResponse.json(fixturePage([beta]));
  }));
  const update = setup({ name: "old" });
  await oldRequest.promise;
  update({ name: "new" });
  await canceled.promise;
  await screen.findByText(beta.name);
  await act(async () => { await delay(220); });
  expect(screen.queryByText(alpha.name)).not.toBeInTheDocument();
});

it("추가 조회 중 조건을 바꾸면 첫 커서로 로딩한다", async () => {
  const requested: { name: string | null; cursor: string | null }[] = [];
  const pageStarted = Promise.withResolvers<void>();
  server.use(http.get(endpoint, async ({ request }) => {
    const { searchParams } = new URL(request.url);
    const cursor = searchParams.get("cursor");
    const name = searchParams.get("name");
    requested.push({ name, cursor });
    if (cursor) {
      pageStarted.resolve();
      await delay(180);
      return HttpResponse.json(fixturePage([extra]));
    }
    return HttpResponse.json(name === "new" ? fixturePage([beta]) : fixturePage([alpha], "next"));
  }));
  const update = setup({});
  await screen.findByText(alpha.name);
  fireEvent.click(screen.getByRole("button", { name: "추가" }));
  await pageStarted.promise;
  update({ name: "new" });
  await screen.findByText(beta.name);
  expect(requested).toContainEqual({ name: "new", cursor: null });
  expect(screen.queryByText(extra.name)).not.toBeInTheDocument();
});

it("빠른 상세 선택에서 이전 UUID의 응답을 표시하지 않는다", async () => {
  const started = Promise.withResolvers<void>();
  server.use(http.get(endpoint, () => HttpResponse.json(fixturePage([]))),
    http.get(endpoint + "/:id", async ({ params }) => {
      if (params.id === alpha.id) { started.resolve(); await delay(160); return HttpResponse.json(fixtureDetail(alpha)); }
      return HttpResponse.json(fixtureDetail(beta));
    }));
  const update = setup({ id: alpha.id });
  await started.promise;
  update({ id: beta.id });
  await waitFor(() => expect(screen.getByLabelText("선택 정보")).toHaveTextContent(beta.name));
  await act(async () => { await delay(200); });
  expect(screen.getByLabelText("선택 정보")).not.toHaveTextContent(alpha.name);
});

it("서버 오류와 잘못된 성공 응답을 구분한다", async () => {
  server.use(http.get(endpoint, ({ request }) => new URL(request.url).searchParams.has("name")
    ? HttpResponse.json({ items: [{ id: "wrong" }] }) : HttpResponse.json({ code: "DATABASE_UNAVAILABLE" }, { status: 503 })));
  const update = setup({});
  await screen.findByText(/정보를 불러올 수 없습니다/);
  update({ name: "malformed" });
  await screen.findByText(/응답을 읽을 수 없습니다/);
});
