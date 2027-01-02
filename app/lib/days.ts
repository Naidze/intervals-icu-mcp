// Days as the website writes them.
const at = (date: string, plus = 0) => new Date(Date.parse(date + "T12:00:00Z") + plus * 864e5);
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Mon 28 Dec" */
export const dayName = (date: string) => {
  const d = at(date);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
export const addDays = (date: string, n: number) => at(date, n).toISOString().slice(0, 10);
