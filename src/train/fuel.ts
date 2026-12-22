// Fueling for a workout: how many carbs per hour and when to start, by length and how hard it is. General
// sports-nutrition guidance (about 30-60 g/h for 1-2.5 h, 60-90 g/h for longer, less for runs, whose gut
// tolerates less); no food tracking. Null for short or easy sessions where water is enough.

export interface Fuel {
  text: string; // one line for the card
  per?: string; // the same as a figure ("60-80 g/h"), when there is one to aim for
  before?: string; // a line on what to eat before, for long or hard sessions
}

export function fuelFor(w: any): Fuel | null {
  if (!w || !w.duration) return null;
  const min = w.duration / 60;
  const ifv = Number(w.if) || 0;
  const hard = ifv >= 0.8;
  const run = w.sport === "run";
  const before = min >= 90 || (hard && min >= 60) ? "Eat a carb-rich meal 2-3 h before, or a snack like a banana 30-60 min before." : undefined;
  if (run) {
    if (min < 75) return null;
    if (min < 120) return { per: "30-45 g/h", text: "Take 30-45 g of carbs per hour (a gel every 30-40 min) from 30 min in, and sip water.", before };
    return { per: "45-60 g/h", text: "Take 45-60 g of carbs per hour from 20-30 min in (a gel every 25-30 min), and drink to thirst.", before };
  }
  if (min < 60) return null;
  if (min < 90) return hard ? { per: "30-60 g/h", text: "Have about 30-60 g of carbs per hour: a carb drink or a gel from 20-30 min in.", before } : { text: "A bottle with some carbs is plenty for this one.", before };
  if (min < 150) return { per: hard ? "60-80 g/h" : "60 g/h", text: `Aim for ${hard ? "60-80" : "about 60"} g of carbs per hour: start at 20 min and eat or drink every 20 min. About 500-750 ml of fluid per hour.`, before };
  return { per: "60-90 g/h", text: "Aim for 60-90 g of carbs per hour from the start: something every 20 min, mixing drink, gels and real food. About 500-750 ml of fluid per hour, more in the heat.", before };
}
