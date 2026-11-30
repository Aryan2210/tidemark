import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { TimelineResponse } from "../types";

interface Props {
  onChange: (asOfTx: number | undefined) => void;
}

const PLAY_INTERVAL_MS = 700;

export default function TimeMachine({ onChange }: Props) {
  const [timeline, setTimeline] = useState<TimelineResponse | null>(null);
  const [index, setIndex] = useState(0); // 0..tx.length; tx.length === "Live"
  const [playing, setPlaying] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    api.getTimeline().then((tl) => {
      setTimeline(tl);
      setIndex(tl.tx.length); // start at Live
    });
  }, []);

  useEffect(() => {
    if (!timeline) return;
    if (index >= timeline.tx.length) {
      onChange(undefined);
    } else {
      onChange(timeline.tx[index]?.tx_id);
    }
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
  const label = current
    ? `v${current.tx_id} — ${new Date(current.changed_at).toLocaleString()} by ${current.changed_by}`
    : "Live (current state)";

  return (
    <div className="time-machine">
      <div className="time-machine-row">
        <button className="btn" onClick={() => setPlaying((p) => !p)} title="Time-lapse through history">
          {playing ? "⏸ Pause" : "▶ Play"}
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
        <span className="time-machine-label">{label}</span>
      </div>
      <div className="snapshot-ticks">
        {timeline.snapshots.map((s) => {
          const txIndex = timeline.tx.findIndex((t) => t.tx_id === s.txId);
          if (txIndex < 0) return null;
          const pct = (txIndex / max) * 100;
          return (
            <span
              key={s.tag}
              className="snapshot-tick"
              style={{ left: `calc(${pct}% + 40px)` }}
              onClick={() => {
                setPlaying(false);
                setIndex(txIndex);
              }}
              title={`Jump to snapshot "${s.tag}"`}
            >
              🏷 {s.tag}
            </span>
          );
        })}
      </div>
    </div>
  );
}
