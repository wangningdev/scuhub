// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FeedbackForm } from "@/components/feedback-form";
import { StrictMode } from "react";
import { VisitTracker } from "@/components/visit-tracker";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState({}, "", "/"); });
test("feedback is text plus optional email, and successful submission has a visible confirmation", async () => {
  const request = vi.fn().mockResolvedValue({ ok: true }); vi.stubGlobal("fetch", request);
  render(<FeedbackForm />);
  const button = screen.getByRole("button", { name: "发送反馈" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(document.querySelector('input[type="file"]')).toBeNull();
  fireEvent.change(screen.getByLabelText("想说点什么？"), { target: { value: "希望增加按学院查看通知的功能" } });
  fireEvent.change(screen.getByLabelText(/邮箱/), { target: { value: "student@example.com" } });
  fireEvent.click(button);
  await screen.findByText("反馈已收到");
  expect(JSON.parse(request.mock.calls[0][1].body)).toMatchObject({ message: "希望增加按学院查看通知的功能", email: "student@example.com", pagePath: "/feedback" });
  fireEvent.click(screen.getByRole("button", { name: "再说一点" }));
  expect((screen.getByLabelText("想说点什么？") as HTMLTextAreaElement).value).toBe("");
});
test("a failed submission keeps the content and reuses its request ID when retrying", async () => {
  const request = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ ok: true }); vi.stubGlobal("fetch", request);
  render(<FeedbackForm />);
  fireEvent.change(screen.getByLabelText("想说点什么？"), { target: { value: "手机上的按钮有时候点不到" } });
  fireEvent.click(screen.getByRole("button", { name: "发送反馈" }));
  await screen.findByRole("alert");
  expect((screen.getByLabelText("想说点什么？") as HTMLTextAreaElement).value).toBe("手机上的按钮有时候点不到");
  fireEvent.click(screen.getByRole("button", { name: "发送反馈" }));
  await screen.findByText("反馈已收到");
  expect(JSON.parse(request.mock.calls[0][1].body).requestId).toBe(JSON.parse(request.mock.calls[1][1].body).requestId);
});
test("visit tracking counts actual route changes once in Strict Mode and sends no search text", async () => {
  const request = vi.fn().mockResolvedValue({ ok: true }); vi.stubGlobal("fetch", request);
  window.history.replaceState({}, "", "/featured?search=private");
  const app = render(<StrictMode><VisitTracker view="featured" /></StrictMode>);
  await waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(JSON.parse(request.mock.calls[0][1].body).path).toBe("/featured");
  window.history.pushState({}, "", "/feedback");
  app.rerender(<StrictMode><VisitTracker view="feedback" /></StrictMode>);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(JSON.parse(request.mock.calls[1][1].body).path).toBe("/feedback");
});
