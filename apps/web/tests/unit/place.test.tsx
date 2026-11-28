import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { PlaceSearch } from "@/features/destination-search/place-search";

const endpoint = "http://localhost:3319/api/v1/places/search";
const server = setupServer();
const place = { id: "fixture", name: "최신 목적지", address: "서울", roadAddress: "", longitude: 126.97, latitude: 37.55 };
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function setup() {
  const client = new QueryClient();
  const choose = vi.fn();
  render(<QueryClientProvider client={client}><PlaceSearch onChoose={choose} /></QueryClientProvider>);
  return { choose, input: screen.getByRole("combobox"), user: userEvent.setup() };
}

it("새 입력에서 이전 장소 요청을 취소하고 최신 제안만 키보드로 선택한다", async () => {
  const first = Promise.withResolvers<void>();
  const abort = Promise.withResolvers<void>();
  server.use(http.get(endpoint, async ({ request }) => {
    if (new URL(request.url).searchParams.get("query") === "이전") {
      request.signal.addEventListener("abort", () => abort.resolve());
      first.resolve();
      await delay(200);
      return HttpResponse.json({ items: [{ ...place, name: "이전 목적지" }], hasNext: false });
    }
    return HttpResponse.json({ items: [place], hasNext: false });
  }));
  const { choose, input, user } = setup();
  fireEvent.change(input, { target: { value: "이전" } });
  await user.type(input, "{Enter}");
  await first.promise;
  fireEvent.change(input, { target: { value: "최신" } });
  await abort.promise;
  await user.type(input, "{Enter}");
  await screen.findByRole("option", { name: /최신 목적지/ });
  await user.keyboard("{ArrowDown}{Enter}");
  expect(choose).toHaveBeenCalledExactlyOnceWith(place);
  expect(screen.queryByRole("option", { name: /이전 목적지/ })).not.toBeInTheDocument();
  expect(input).toHaveFocus();
});

it("제공자 인증 실패를 자동 재호출 없이 표시한다", async () => {
  const attempts = vi.fn();
  server.use(http.get(endpoint, () => {
    attempts();
    return HttpResponse.json({ code: "PLACE_AUTH" }, { status: 502 });
  }));
  const { input, user } = setup();
  fireEvent.change(input, { target: { value: "서울" } });
  await user.type(input, "{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("인증을 확인");
  expect(attempts).toHaveBeenCalledTimes(1);
});
