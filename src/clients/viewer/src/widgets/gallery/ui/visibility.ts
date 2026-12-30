type Watch = (element: Element, change: (on: boolean) => void) => () => void;

function watcher(rootMargin: string): Watch {
  const changes = new Map<Element, (on: boolean) => void>();
  let observer: IntersectionObserver | null = null;
  return (element, change) => {
    observer ??= new IntersectionObserver(entries => { for (const e of entries) changes.get(e.target)?.(e.isIntersecting); }, { rootMargin });
    changes.set(element, change);
    observer.observe(element);
    return () => { changes.delete(element); observer?.unobserve(element); };
  };
}

export const watchVisible = watcher('0px');
export const watchNear = watcher('200% 0px');
