import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { TimelineResponse } from "../types";
import { Pause, Play } from "./icons";

interface Props {
  onChange: (asOfTx: number | undefined) => void;
  /** Version to open on (e.g. when jumping from a snapshot). Defaults to the live state. */
  initialTxId?: number | undefined;
  refreshKey?: number;
}

const PLAY_INTERVAL_MS = 650;

export default function TimeMachine({ onChange, initialTxId, refreshKey }: Props) {
  const [timeline, setTimeline] = useState<TimelineResponse | null>(null);
  const [index, setIndex] = useState(0); // 0..tx.length; tx.length === "Live"
  const [playing, setPlaying] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    api.getTimeline().then((tl) => {
      setTimeline(tl);
      const start = initialTxId !== undefined ? tl.tx.findIndex((t) => t.tx_id === initialTxId) : -1;
      setIndex(start >= 0 ? start : tl.tx.length);
    });
  }, [initialTxId, refreshKey]);

  useEffect(() => {
    if (!timeline) return;
    onChange(index >= timeline.tx.length ? undefined : timeline.tx[index]?.tx_id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, timeline]);

  useEffect(() => {
    if (playing && timeline) {
      timerRef.current = setInterval(() => {
        setIndex((i) => {
          if (i >= timeline.tx.length) {
            setPlaying(false);
            return i;
          }
          return i + 1;
        });
      }, PLAY_INTERVAL_MS);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [playing, timeline]);

  if (!timeline) return <div className="time-machine">Loading timeline…</div>;
  if (timeline.tx.length === 0) {
    return <div className="time-machine empty-state">No history yet — make some writes first.</div>;
  }

  const max = timeline.tx.length;
  const current = index >= max ? null : timeline.tx[index];

  return (
    <div className="time-machine">
      <div className="time-machine-row">
        <button
          className="btn"
          onClick={() => {
            if (!playing && index >= max) setIndex(0);
            setPlaying((p) => !p);
          }}
          title="Time-lapse through history"
        >
          {playing ? <Pause /> : <Play />}
          {playing ? "Pause" : "Replay"}
        </button>
        <input
          type="range"
          min={0}
          max={max}
          value={index}
          onChange={(e) => {
            setPlaying(false);
            setIndex(Number(e.target.value));
          }}
        />
        <span className="time-machine-label">
          {current ? (
            <>
              <strong>v{current.tx_id}</strong> · {new Date(current.changed_at).toLocaleString()} ·{" "}
              {current.changed_by}
            </>
          ) : (
            <>
              <strong>LIVE</strong> · current state · {max} versions
            </>
          )}
        </span>
      </div>
      {timeline.snapshots.length > 0 && (
        <div className="snapshot-ticks">
          {timeline.snapshots.map((s) => {
            const txIndex = timeline.tx.findIndex((t) => t.tx_id === s.txId);
            if (txIndex < 0) return null;
            return (
              <span
                key={s.tag}
                className="snapshot-tick"
                style={{ left: `${(txIndex / max) * 100}%` }}
                onClick={() => {
                  setPlaying(false);
                  setIndex(txIndex);
                }}
                title={`Jump to snapshot "${s.tag}"`}
              >
                {s.tag}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
