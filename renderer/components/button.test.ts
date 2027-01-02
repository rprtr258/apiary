import {describe, test, expect, mock} from "bun:test";
import NButton from "./button.ts";

describe("NButton", () => {
  test("renders button with children", () => {
    const clickMock = mock(() => {});
    const button = NButton({
      on: {click: clickMock},
    }, "Click me", "!").el;

    expect(button.tagName).toBe("BUTTON");
    expect(button.textContent).toBe("Click me!");
  });

  test("calls click callback on click", () => {
    const clickMock = mock(() => {});
    const button = NButton({
      on: {click: clickMock},
    }, "Test").el;

    button.click();
    expect(clickMock).toHaveBeenCalledTimes(1);
  });

  test("applies custom styles and classes", () => {
    const clickMock = mock(() => {});
    const button = NButton({
      on: {click: clickMock},
      style: {width: "100px", backgroundColor: "red"},
      class: "test-button primary",
    }, "Styled").el;

    expect(button.classList).toContainValues(["test-button", "primary"]);
    expect(button.style.width).toBe("100px");
    expect(button.style.backgroundColor).toBe("red");
  });

  test("handles disabled state", () => {
    const clickMock = mock(() => {});
    const button = NButton({
      on: {click: clickMock},
      disabled: true,
    }, "Disabled").el;

    expect(button.disabled).toBe(true);

    button.click();
    expect(clickMock).toHaveBeenCalledTimes(0);
  });

  test("handles primary type", () => {
    const clickMock = mock(() => {});
    const button = NButton({
      on: {click: clickMock},
      primary: true,
    }, "Primary").el;

    expect(button.tagName).toBe("BUTTON");
    expect(button.textContent).toBe("Primary");
  });

  test("stays enabled during click handling, keeping focus", async () => {
    let disabledDuringClick: boolean | undefined;
    const button = NButton({
      on: {click: async () => {
        disabledDuringClick = button.disabled;
      }},
    }, "Toggle").el;
    document.body.append(button);
    button.focus();

    button.click();
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(disabledDuringClick).toBe(false);
    expect(document.activeElement).toBe(button);
    expect(button.disabled).toBe(false);
  });

  test("ignores clicks while a previous click is still in flight", async () => {
    let calls = 0;
    const button = NButton({
      on: {click: async () => {
        calls++;
        await new Promise(resolve => setTimeout(resolve, 1));
      }},
    }, "Once").el;

    button.click();
    expect(button.getAttribute("aria-busy")).toBe("true");
    button.click();
    await new Promise(resolve => setTimeout(resolve, 5));
    expect(button.getAttribute("aria-busy")).toBe("false");

    expect(calls).toBe(1);
  });
});
