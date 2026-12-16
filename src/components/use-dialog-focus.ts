"use client";

import { useEffect, useEffectEvent, useRef, type RefObject } from "react";

const focusable = 'a[href], button, input, select, textarea, [tabindex]';

export function useDialogFocus<T extends HTMLElement>(
  open: boolean,
  onClose: () => void,
  returnTarget?: RefObject<HTMLElement | null>,
) {
  const panel = useRef<T>(null);
  const close = useEffectEvent(onClose);

  useEffect(() => {
    const element = panel.current;
    if (!open || !element) return;
    const previous = returnTarget?.current ?? document.activeElement;
    const controls = () => Array.from(element.querySelectorAll<HTMLElement>(focusable)).filter(
      (item) => item.tabIndex >= 0 && !item.matches(":disabled") && !item.closest('[hidden], [inert], [aria-hidden="true"]'),
    );
    function containFocus(event: FocusEvent) {
      if (element?.closest("[inert]")) return;
      if (event.target instanceof Node && !element?.contains(event.target)) controls()[0]?.focus();
    }
    function onKey(event: KeyboardEvent) {
      if (element?.closest("[inert]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;
      const items = controls();
      const first = items[0];
      const last = items.at(-1);
      const focused = document.activeElement;
      if (!element?.contains(focused) || focused === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
    controls()[0]?.focus();
    document.addEventListener("focusin", containFocus);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("focusin", containFocus);
      window.removeEventListener("keydown", onKey);
      if (previous instanceof HTMLElement && previous.isConnected && previous !== document.body) {
        previous.focus();
      } else {
        const fallback = document.querySelector<HTMLElement>(".v2-feed-item .detail-btn")
          ?? document.querySelector<HTMLElement>("main h1[tabindex]") ?? document.querySelector<HTMLElement>("main");
        fallback?.focus();
      }
    };
  }, [open, returnTarget]);
  return panel;
}
