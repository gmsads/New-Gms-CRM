// Loads one report. Refetches when `key` changes; keeps the last data on screen while reloading.
import { useEffect, useRef, useState } from 'react';

export default function useReport(fetcher, key) {
  const [res, setRes] = useState({ key: null, data: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const fetchRef = useRef(fetcher);
  useEffect(() => { fetchRef.current = fetcher; });

  const want = `${key}#${attempt}`;
  useEffect(() => {
    let live = true;
    fetchRef.current()
      .then((r) => { if (live) setRes({ key: want, data: r.data, error: '' }); })
      .catch((e) => { if (live) setRes((p) => ({ ...p, key: want, error: e.message || 'Please try again.' })); });
    return () => { live = false; };
  }, [want]);

  return {
    data: res.data,
    loading: res.key !== want,
    error: res.key === want ? res.error : '',
    retry: () => setAttempt((a) => a + 1),
  };
}
