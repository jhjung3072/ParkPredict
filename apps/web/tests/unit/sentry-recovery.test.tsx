import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PanelBoundary } from "@/shared/ui/recovery";

it("부분 렌더링 오류를 격리하고 재시도할 수 있다", () => {
  let fail = true;
  function Content() {
    if (fail) throw new Error("fixture-private-exception");
    return <span>지도를 복구했습니다.</span>;
  }
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    render(<><p>주차장 목록</p><PanelBoundary text="지도를 불러오지 못했습니다."><Content /></PanelBoundary></>);
    expect(screen.getByText("주차장 목록")).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("지도를 불러오지 못했습니다.");
    expect(screen.queryByText("fixture-private-exception")).not.toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(screen.getByText("지도를 복구했습니다.")).toBeVisible();
  } finally {
    consoleError.mockRestore();
  }
});
