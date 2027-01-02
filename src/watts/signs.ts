// The drawings of the sports' signs (sporticon.tsx), also for the phone app. They stay SVG text:
// the app draws them with its own renderer (app/ui/sign.tsx).

export type SportSign = "ride" | "run" | "strength" | "mobility" | "rest";
export const SIGNS: Record<SportSign, string> = {
  ride: '<circle cx="5.3" cy="17.2" r="3.6" stroke-width="1.8"/><circle cx="18.7" cy="17.2" r="3.6" stroke-width="1.8"/><circle cx="16.5" cy="4.2" r="1.9" fill="currentColor" stroke="none"/><path d="M9.3 10.6l4-3.4" stroke-width="3.4"/><path d="M13.7 7.3l2.2 3.2h2.8" stroke-width="1.9"/><path d="M9.3 11.2l3.2 2.7v3.6" stroke-width="2.3"/>',
  run: '<circle cx="15.4" cy="3.9" r="1.9" fill="currentColor" stroke="none"/><path d="M12.9 8.2l-1.7 4.8" stroke-width="3.6"/><path d="M12.6 7.7L8.8 8.3 7 11.3M13.6 8.2l2.2 3 3.3.5" stroke-width="1.9"/><path d="M11.7 13.4l3 2.8-.7 5M10.7 13.7l-1.7 3.8-4.6.3" stroke-width="2.4"/>',
  strength:
    '<path d="M8 12h8" stroke-width="2.4"/><path d="M7.2 6.5v11M16.8 6.5v11" stroke-width="3.2"/><path d="M3.2 9.3v5.4M20.8 9.3v5.4" stroke-width="2.4"/>',
  rest: '<path d="M3 11.5h8.2L3 21h8.2" stroke-width="2.4"/><path d="M13 7.5h5L13 13.5h5" stroke-width="2"/><path d="M17.8 2.5h3.4l-3.4 4h3.4" stroke-width="1.7"/>',
  mobility:
    '<circle cx="16.6" cy="6.9" r="1.9" fill="currentColor" stroke="none"/><path d="M11.3 8.2l3.4 2.2-1.5 4.8-3.8-.3z" fill="currentColor" stroke-width="1.6"/><path d="M11.5 8.5C12 6 13.8 4 17.3 2.5" stroke-width="2"/><path d="M9.9 14.9L6 21.5M12.7 15.1l3.5 6.4" stroke-width="2.4"/><path d="M14.7 10.4l3.2 2.9-4 2" stroke-width="1.6"/>',
};
