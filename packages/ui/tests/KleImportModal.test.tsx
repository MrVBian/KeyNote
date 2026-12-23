// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { KleImportModal } from "../src/index.js";

afterEach(cleanup);

it("imports a layout, repairs an unmatched key by recording a physical key, and saves through the host callback", async () => {
  const user = userEvent.setup();
  const onSaveLayout = vi.fn();
  render(<KleImportModal onSaveLayout={onSaveLayout} onClose={vi.fn()} />);

  fireEvent.change(screen.getByLabelText("粘贴 KLE JSON"), {
    target: { value: JSON.stringify([["A", "未知宏键"]]) },
  });
  expect(screen.getByRole("button", { name: "请先修正未识别或重复键" })).toBeDisabled();

  await user.click(screen.getByRole("button", { name: "按实体键录入" }));
  fireEvent.keyDown(window, { key: "F13", code: "F13" });
  expect(screen.getByLabelText("KeyboardEvent.code")).toHaveValue("F13");

  await user.click(screen.getByRole("switch", { name: "保存后立即切换当前软件使用此配列" }));
  await user.click(screen.getByRole("button", { name: "保存配列" }));
  expect(onSaveLayout).toHaveBeenCalledOnce();
  expect(onSaveLayout).toHaveBeenCalledWith(expect.objectContaining({
    source: "kle",
    keys: expect.arrayContaining([expect.objectContaining({ code: "KeyA" }), expect.objectContaining({ code: "F13" })]),
  }), false);
});
