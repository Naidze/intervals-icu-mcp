// Opens More from anywhere: its sheet belongs to the tabs (app/(tabs)/_layout.tsx).
let show: (() => void) | null = null;
export const openMore = () => show?.();
export function onMore(f: () => void) {
  show = f;
  return () => {
    if (show === f) show = null;
  };
}
