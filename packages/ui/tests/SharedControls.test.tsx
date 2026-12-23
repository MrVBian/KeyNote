// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuietSwitch } from "../src/index.js";

afterEach(cleanup);

describe("QuietSwitch", () => {
  it("exposes switch role and aria-checked, toggles on click and Space/Enter", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<QuietSwitch checked={false} onChange={onChange} label="Feature" />);
    const sw = screen.getByRole("switch", { name: "Feature" });
    expect(sw).toHaveAttribute("aria-checked", "false");
    await user.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
    fireEvent.keyDown(sw, { key: " " });
    expect(onChange).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(sw, { key: "Enter" });
    expect(onChange).toHaveBeenCalledTimes(3);
  });
});
