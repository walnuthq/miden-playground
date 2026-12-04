import { useCallback, useLayoutEffect, useState } from "react";

// An element's width (its border box), kept up to date with a
// `ResizeObserver`: undefined until measured. Measured once before the first
// paint, so a layout that depends on it doesn't flash. A hidden element (width
// 0, e.g. in an inactive tab) keeps its last width: hiding it changes nothing
// in what it shows. SDK-free.
const useElementWidth = <T extends HTMLElement>() => {
  const [element, setElement] = useState<T | null>(null);
  const [width, setWidth] = useState<number>();
  const ref = useCallback((node: T | null) => setElement(node), []);
  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const update = () => {
      const next = element.getBoundingClientRect().width;
      if (next > 0) {
        setWidth(next);
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [ref, width] as const;
};

export default useElementWidth;
