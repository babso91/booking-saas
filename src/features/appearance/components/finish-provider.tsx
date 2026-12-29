"use client";

import {
  createContext,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { defaultFinish, type Finish, type FinishPatch } from "../finish";
import { saveFinish } from "../server/save-finish";

type FinishContext = {
  finish: Finish;
  change: (changes: FinishPatch) => void;
  status: "idle" | "saving" | "error";
};
const Context = createContext<FinishContext>({
  finish: defaultFinish,
  change: () => {},
  status: "idle",
});
export const useFinish = () => useContext(Context);

export function FinishProvider({
  initial = defaultFinish,
  membershipId,
  children,
}: {
  initial?: Finish;
  membershipId?: string;
  children: ReactNode;
}) {
  const [finish, setFinish] = useState(initial);
  const [status, setStatus] = useState<FinishContext["status"]>("idle");
  const pending = useRef<FinishPatch>({});
  const writing = useRef(false);
  const saved = useRef(initial);

  async function change(changes: FinishPatch) {
    setFinish((previous) => ({ ...previous, ...changes }));
    if (!membershipId) return;
    Object.assign(pending.current, changes);
    if (writing.current) return;
    writing.current = true;
    setStatus("saving");
    let failed = false;
    while (Object.keys(pending.current).length) {
      // Keep local feedback immediate while coalescing colour/slider writes.
      if (
        "transparency" in pending.current ||
        Object.keys(pending.current).some((key) => key.endsWith("Color")) ||
        "bend" in pending.current ||
        "reflections" in pending.current
      ) {
        await new Promise((resolve) => window.setTimeout(resolve, 300));
      }
      const patch = pending.current;
      pending.current = {};
      try {
        const result = await saveFinish({ membershipId, changes: patch });
        if (!result.ok) throw new Error("save");
        saved.current = { ...saved.current, ...patch };
      } catch {
        failed = true;
      }
      setFinish({ ...saved.current, ...pending.current });
    }
    writing.current = false;
    setStatus(failed ? "error" : "idle");
  }
  return (
    <Context.Provider value={{ finish, change, status }}>
      {children}
    </Context.Provider>
  );
}
