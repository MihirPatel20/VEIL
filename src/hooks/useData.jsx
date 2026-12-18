import { useEffect, useState } from "react";
import { RotateCcw, LoaderCircle } from "lucide-react";

function useData(fn, deps) {
  const [state, set] = useState({}),
    [retry, refresh] = useState(0);
  const key = JSON.stringify([...deps, retry]);
  useEffect(() => {
    const a = new AbortController();
    Promise.resolve()
      .then(() => fn(a.signal))
      .then((value) => {
        if (!a.signal.aborted) set({ key, value });
      })
      .catch((e) => {
        if (!a.signal.aborted) set({ key, error: e.message });
      });
    return () => a.abort();
  }, [key]);
  return [
    state.key === key ? state.value : null,
    state.key === key && state.error ? (
      <div className="empty">
        {state.error}
        <button onClick={() => refresh(retry + 1)}>
          <RotateCcw />
          Retry
        </button>
      </div>
    ) : (
      <div className="busy">
        <LoaderCircle className="spin" />
      </div>
    ),
  ];
}

export { useData };
