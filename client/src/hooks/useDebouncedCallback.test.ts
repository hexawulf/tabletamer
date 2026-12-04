import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDebouncedCallback } from "./useDebouncedCallback";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useDebouncedCallback", () => {
  it("collapses rapid calls into one, with the latest arguments", () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useDebouncedCallback(fn, 150));
    act(() => {
      result.current("a");
      result.current("ab");
      result.current("abc");
    });
    expect(fn).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(149);
    });
    expect(fn).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("abc");
  });

  it("runs again after the delay passes between calls", () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useDebouncedCallback(fn, 100));
    act(() => {
      result.current("x");
      vi.advanceTimersByTime(100);
      result.current("y");
      vi.advanceTimersByTime(100);
    });
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenNthCalledWith(1, "x");
    expect(fn).toHaveBeenNthCalledWith(2, "y");
  });

  it("always calls the latest fn (no stale closure)", () => {
    let value = "first";
    const fn = vi.fn(() => value);
    const { result, rerender } = renderHook(({ v }) => useDebouncedCallback(() => fn(v), 50), {
      initialProps: { v: "first" },
    });
    value = "second";
    rerender({ v: "second" });
    act(() => {
      result.current();
      vi.advanceTimersByTime(50);
    });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("clears the pending timer on unmount", () => {
    const fn = vi.fn();
    const { result, unmount } = renderHook(() => useDebouncedCallback(fn, 100));
    act(() => {
      result.current("z");
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(fn).not.toHaveBeenCalled();
  });
});
