// Counts what was changed in the app, so a screen that comes back knows whether its answer is still right.
let n = 0;
export const changes = () => n;
export const changed = () => void n++;
