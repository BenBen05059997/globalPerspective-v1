export const DAY = 86400000;
export const ms = (d) => Date.parse(`${String(d).slice(0, 10)}T00:00:00Z`);
export const iso = (t) => new Date(t).toISOString().slice(0, 10);
export const mondayOnOrAfter = (t) => t + ((8 - new Date(t).getUTCDay()) % 7) * DAY;
