"use client";

import { useEffect, useState } from "react";
import type { Notice, NoticeKind } from "@/client/liveSession";
import { Icon } from "./icons";

const COPY: Record<NoticeKind, { title: string; help: string }> = {
  "mic-denied": {
    title: "The microphone is blocked",
    help: "Allow it for this site in your browser's settings, then start again. Or type your commentary below.",
  },
  "mic-missing": { title: "No microphone found", help: "Plug one in and start again. Or type your commentary below." },
  "mic-busy": { title: "The microphone stopped", help: "Another app may be using it. Close that app and start again." },
  "mic-unsupported": {
    title: "This browser cannot use the microphone here",
    help: "Try a recent Chrome or Safari on a secure (https) page. Or type your commentary below.",
  },
  rate: { title: "Too many lines at once", help: "The last line was skipped." },
  budget: {
    title: "The free allowance is used up",
    help: "Carry on with your own Sarvam key, or come back after midnight, India time.",
  },
  "key-refused": { title: "Sarvam did not accept your key", help: "Check that you copied all of it, or remove it to use the free demo." },
  "key-empty": { title: "Your Sarvam account is out of credits", help: "Add credits on Sarvam's dashboard, or remove your key to use the free demo." },
  offline: { title: "You are offline", help: "Lines said now will not be sent. Reconnect to carry on." },
  network: { title: "The connection dropped", help: "The last line was lost. New lines will be tried as normal." },
  server: { title: "The server had a problem", help: "The last line did not go through. New lines will be tried as normal." },
  refused: { title: "That line was not accepted", help: "Try it again with different words or settings." },
};

export function NoticeBar({ notice, onClose, onKey }: { notice: Notice; onClose: () => void; onKey: () => void }) {
  const { title, help } = COPY[notice.kind];
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg bg-butter py-3 pr-2 pl-4 text-maroon">
      <div className="flex-1">
        <p className="font-bold">{title}</p>
        <p>
          {help} {notice.kind === "refused" && notice.detail}
          {notice.until && <Countdown until={notice.until} />}
        </p>
        {["budget", "key-refused", "key-empty"].includes(notice.kind) && (
          <button type="button" className="font-bold underline underline-offset-4" onClick={onKey}>
            {notice.kind === "budget" ? "Use my own key" : "Change my key"}
          </button>
        )}
      </div>
      <button type="button" aria-label="Close message" className="grid size-11 place-items-center rounded-lg hover:bg-night/10" onClick={onClose}>
        <Icon name="close" />
      </button>
    </div>
  );
}

function Countdown({ until }: { until: number }) {
  const [left, setLeft] = useState(() => until - Date.now());
  useEffect(() => {
    const timer = setInterval(() => setLeft(until - Date.now()), 500);
    return () => clearInterval(timer);
  }, [until]);
  return left > 0 ? <>Wait {Math.ceil(left / 1000)} seconds before the next one.</> : <>You can carry on now.</>;
}
