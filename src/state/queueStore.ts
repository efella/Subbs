import { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildAndEnqueueSeason,
  enqueueJobs,
  getQueueState,
  onQueueLog,
  onQueueProgress,
  onQueueStatus,
  queueControl,
} from "../lib/tauri";
import type {
  MuxJobSpec,
  QueueJobState,
  SeasonBuildRequest,
} from "../types/ipc";

export function useQueueStore() {
  const [items, setItems] = useState<QueueJobState[]>([]);

  const refresh = useCallback(async () => {
    const next = await getQueueState().catch(() => null);
    if (next) setItems(next);
  }, []);

  useEffect(() => {
    refresh();
    let unsubs: Array<() => void> = [];
    (async () => {
      const [u1, u2, u3] = await Promise.all([
        onQueueProgress((p) => {
          setItems((prev) =>
            prev.map((item) =>
              item.jobId === p.jobId
                ? {
                    ...item,
                    percent: p.percent,
                    speed: p.speed,
                    etaSecs: p.etaSecs,
                  }
                : item
            )
          );
        }),
        onQueueStatus((s) => {
          setItems((prev) =>
            prev.map((item) =>
              item.jobId === s.jobId
                ? {
                    ...item,
                    status: s.status,
                    percent: s.status === "done" ? 100 : item.percent,
                    outputPath: s.outputPath ?? item.outputPath,
                    error: s.error ?? null,
                  }
                : item
            )
          );
        }),
        onQueueLog((l) => {
          setItems((prev) =>
            prev.map((item) =>
              item.jobId === l.jobId
                ? {
                    ...item,
                    logs: [...item.logs.slice(-199), l.line],
                  }
                : item
            )
          );
        }),
      ]);
      unsubs = [u1, u2, u3];
    })();
    return () => {
      for (const u of unsubs) u();
    };
  }, [refresh]);

  const enqueue = useCallback(async (jobs: MuxJobSpec[]) => {
    const next = await enqueueJobs(jobs);
    setItems(next);
    return next;
  }, []);

  const enqueueSeason = useCallback(async (req: SeasonBuildRequest) => {
    const next = await buildAndEnqueueSeason(req);
    setItems(next);
    return next;
  }, []);

  const start = useCallback(async () => {
    const next = await queueControl("start");
    setItems(next);
    return next;
  }, []);

  const pause = useCallback(async () => {
    const next = await queueControl("pause");
    setItems(next);
    return next;
  }, []);

  const cancelCurrent = useCallback(async () => {
    const next = await queueControl("cancel_current");
    setItems(next);
    return next;
  }, []);

  const remove = useCallback(async (jobId: string) => {
    const next = await queueControl("remove", jobId);
    setItems(next);
    return next;
  }, []);

  const clearDone = useCallback(async () => {
    const next = await queueControl("clear_done");
    setItems(next);
    return next;
  }, []);

  const runningCount = useMemo(
    () => items.filter((i) => i.status === "running").length,
    [items]
  );
  const pendingCount = useMemo(
    () => items.filter((i) => i.status === "pending").length,
    [items]
  );

  return {
    items,
    runningCount,
    pendingCount,
    refresh,
    enqueue,
    enqueueSeason,
    start,
    pause,
    cancelCurrent,
    remove,
    clearDone,
  };
}
