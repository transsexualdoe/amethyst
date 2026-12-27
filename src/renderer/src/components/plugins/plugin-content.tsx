import { useEffect, useRef } from 'react';

type Render = import('amethyst').Render;

/** An element that a plugin fills itself. */
export function PluginContent({ render }: { render: Render }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Its own element each time, so that what comes late from an earlier one is not seen.
    const element = document.createElement('div');
    element.className = 'plugin-content';
    ref.current?.append(element);
    const leave = render(element);
    return () => {
      leave?.();
      element.remove();
    };
  }, [render]);
  return <div ref={ref} />;
}
