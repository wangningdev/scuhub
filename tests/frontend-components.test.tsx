// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { PreferencesProvider, usePreferences } from "@/components/preferences";
import { LinkReportDialog } from "@/components/link-report-dialog";
import { sites } from "@/data/sites";
import { StrictMode } from "react";
import { DeadlineList } from "@/components/workspace-ui";
import { posts } from "@/data/posts";
const key = "scu24h.preferences.v1";
beforeEach(() => {
  localStorage.clear();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    queueMicrotask(() => this.dispatchEvent(new Event('close')));
  };
});
test('Strict Mode cleanup does not close a reopened feedback dialog', async () => {
  const onClose = vi.fn();
  render(<StrictMode><LinkReportDialog site={sites[0]} onClose={onClose} /></StrictMode>);
  await waitFor(() => expect((screen.getByRole('dialog') as HTMLDialogElement).open).toBe(true));
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', {name: '关闭反馈'}));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
});
test('reading reminders preserves original deadline items', async () => {
  const upcoming = posts.filter(p => p.deadlineStatus === 'confirmed');
  render(<PreferencesProvider><DeadlineList posts={upcoming} now={Date.parse('2026-09-14T10:00:00+08:00')} /></PreferencesProvider>);
  await waitFor(() => expect(screen.getByText('全部已读')).toBeTruthy());
  fireEvent.click(screen.getByText('全部已读'));
  await waitFor(() => expect(screen.queryByText('全部已读')).toBeNull());
  expect(screen.getAllByRole('article').length).toBe(upcoming.length);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function Probe() {
  const { prefs, setPrefs } = usePreferences();
  return (
    <button
      onClick={() =>
        setPrefs((p) => ({
          ...p,
          favoriteSiteIds: [...p.favoriteSiteIds, "jwc"],
        }))
      }
    >
      {prefs.favoriteSiteIds.join(",") || "empty"}
    </button>
  );
}
test("loads existing favorites before writing, and retains edits after remount", async () => {
  localStorage.setItem(key, JSON.stringify({ favoriteSiteIds: ["library"] }));
  const first = render(
    <PreferencesProvider>
      <Probe />
    </PreferencesProvider>,
  );
  await screen.findByText("library");
  fireEvent.click(screen.getByText("library"));
  await waitFor(() =>
    expect(JSON.parse(localStorage.getItem(key)!).favoriteSiteIds).toEqual([
      "library",
      "jwc",
    ]),
  );
  first.unmount();
  render(
    <PreferencesProvider>
      <Probe />
    </PreferencesProvider>,
  );
  await screen.findByText("library,jwc");
});
test("corrupt or unavailable storage does not stop session interaction", async () => {
  localStorage.setItem(key, "{bad");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw Error("unavailable");
  });
  render(
    <PreferencesProvider>
      <Probe />
    </PreferencesProvider>,
  );
  await waitFor(() => expect(screen.getByText("empty")).toBeTruthy());
  fireEvent.click(screen.getByText("empty"));
  await screen.findByText("jwc");
});
test.each([429, 503])(
  "feedback %i preserves text and permits retry",
  async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status }));
    render(<LinkReportDialog site={sites[0]} onClose={() => {}} />);
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "打不开的链接" },
    });
    fireEvent.click(screen.getByRole("button", { name: "提交反馈" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      status === 429 ? "明天再试" : "暂不可用",
    );
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(
      "打不开的链接",
    );
    expect(
      (screen.getByRole("button", { name: "提交反馈" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  },
);
test("successful feedback displays receipt", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 201 }));
  render(<LinkReportDialog site={sites[0]} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "提交反馈" }));
  await screen.findByText("反馈已收到");
});
