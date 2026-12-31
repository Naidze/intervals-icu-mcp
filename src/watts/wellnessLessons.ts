import type { Question } from "./learntry.js";

type Step = [reading: string, label: string, explanation: string];
interface Topic {
  id: string;
  title: string;
  intro: string;
  more: string[];
  prompt: string;
  steps: [Step, Step, Step];
  questions: [Question, Question, Question];
}

function ask(q: string, right: string, why: string, other: string, hint: string, last: string, tip: string, position: number): Question {
  const order = [1, 2];
  order.splice(position, 0, 0);
  return { q, a: [[right, why], [other, hint], [last, tip]], order };
}

export const wellness: Topic[] = [
  {
    id: "hrv", title: "Why your HRV is personal",
    intro: "Heart rate variability (HRV) describes how much the gaps between heartbeats change. At 60 beats a minute, two gaps might be 970 and 1,030 milliseconds. They average one second, even though they differ.",
    prompt: "Keep last night at 50 ms. Slide between three athletes’ usual ranges.",
    steps: [
      ["50 ms · usual range 42–56 ms", "In range", "This fits the athlete’s recent nights."],
      ["50 ms · usual range 54–68 ms", "Just below", "Check the seven-day average. Was this a single dip?"],
      ["50 ms · usual range 70–90 ms", "Well below", "A bigger change for this athlete. Check sleep and how they feel too."],
    ],
    more: [
      "Your nervous system adjusts the timing as you breathe, rest and respond to strain. Age, genetics and training all shape your usual pattern. Two people can be equally fit with very different HRV.",
      "Watts Next needs at least 21 previous nights within the past 60 days to build your range. It compares both last night and your seven-day average with that range. A low night can matter even when the average looks fine.",
      "Stick with the same device and measurement routine where you can. Watches can calculate variability differently, so switching devices can shift the numbers."
    ],
    questions: [
      ask("Two people average 60 bpm. Can their HRV differ?", "Yes, the gaps can vary", "An average hides beat-to-beat changes.", "No, both average one second", "A short gap and a long one can average one second.", "Only during exercise", "Timing varies even during sleep.", 1),
      ask("A friend gets 80 ms and you get 45 ms. What helps most?", "Your usual range", "Your own history gives 45 ms meaning.", "The difference of 35 ms", "Different people have different baselines.", "A target of 80 ms", "Your friend’s number isn’t a training goal.", 2),
      ask("Ten nights recorded and no HRV range yet. Why?", "More nights are needed", "The range takes at least 21 prior nights.", "The readings are too low", "The number of nights matters here.", "You need a fitness test", "A fitness test measures something else.", 0),
    ],
  },
  {
    id: "rhr", title: "Resting heart rate (RHR)",
    intro: "RHR counts how many times your heart beats per minute while you’re at rest. A familiar number can be a useful clue. If your usual 52 rises to 59, your body may be working harder than usual.",
    prompt: "Your usual rate is 52 bpm. Change this morning’s reading.",
    steps: [
      ["52 bpm · no change", "52 bpm", "Right on your usual rate."],
      ["56 bpm · up 4", "56 bpm", "This rise starts to lower readiness."],
      ["59 bpm · up 7", "59 bpm", "A bigger rise. Look for other changes before a hard session."],
    ],
    more: ["Heat, dehydration, illness and a tough session can all raise RHR. Compare similar mornings, before coffee or activity. One reading can’t tell you the cause.", "Look back over several days. If RHR stays up while HRV falls and you feel drained, take the pattern seriously."],
    questions: [
      ask("Which reading is 4 bpm above a usual 58?", "62 bpm", "That rise can lower readiness.", "54 bpm", "That’s four below.", "58 bpm", "That matches the baseline.", 2),
      ask("When is a useful time to compare your pulse?", "Before getting up each morning", "Similar conditions make changes easier to interpret.", "After different workouts", "Exercise changes your pulse.", "After a different amount of coffee", "Caffeine can affect the comparison.", 0),
      ask("Your RHR rose after a hot day. What do you know?", "It’s up, with several possible causes", "Check hydration, recent effort and how you feel.", "You’ve lost fitness", "One morning can’t establish that.", "You’re definitely ill", "Heat and dehydration can also raise it.", 1),
    ],
  },
  {
    id: "sleep", title: "Sleep time, stages and score",
    intro: "Time asleep is the part of the night you actually slept. A sleep score combines several clues into a device’s estimate of sleep quality. The same eight hours in bed can produce very different nights.",
    prompt: "Stay in bed from 11 pm to 7 am. Change the total time awake.",
    steps: [
      ["15 minutes awake", "7 h 45 asleep", "Most of the eight hours went to sleep."],
      ["1 hour awake", "7 h asleep", "Time falling asleep and overnight waking both count as awake."],
      ["2 hours awake", "6 h asleep", "Under 6 h 30 lowers readiness in Watts Next, even with a good score."],
    ],
    more: ["You cycle through lighter sleep, deep sleep and REM (rapid eye movement) sleep. Watches estimate stages from signals like movement and pulse. Treat the minutes in each stage as approximate.", "A low sleep score can also lower readiness. Check the last seven nights for a run of short nights. The app’s cutoff is a scoring rule, and your own sleep needs may be higher."],
    questions: [
      ask("Nine hours in bed with two awake. How much sleep?", "Seven hours", "Subtract the time awake.", "Nine hours", "That’s time in bed.", "Eleven hours", "Awake time is already included.", 0),
      ask("Your watch reports 23 minutes of deep sleep. How precise is that?", "It’s an estimate", "The watch infers sleep stages from other signals.", "Exact to the minute", "A precise display can still be approximate.", "It measures only awake time", "Deep sleep is a sleep stage.", 1),
      ask("Six hours of sleep with a high score. What can still lower readiness?", "Short duration", "Duration and score can each count.", "Only the REM label", "The app looks at total sleep too.", "Nothing with a high score", "The score doesn’t cancel a short night.", 2),
    ],
  },
  {
    id: "stress", title: "Stress and Body Battery",
    intro: "Garmin uses changes in beat timing at rest to estimate physical stress. A busy mind, illness or recovery from exercise can all show up. Body Battery estimates energy reserves as rest recharges you and activity and stress draw them down.",
    prompt: "Start the night at 25. Change how much Body Battery recharges.",
    steps: [
      ["Gain 65 overnight", "Peak 90", "A strong recharge can lift readiness."],
      ["Gain 30 overnight", "Peak 55", "A partial recharge can lower readiness a little."],
      ["Gain 10 overnight", "Peak 35", "A low peak can lower readiness more. Check how you feel."],
    ],
    more: ["Watts Next looks at the overnight peak. By lunchtime the live value may be much lower. These are estimates on a 100-point scale, so a reading of 50 doesn’t mean you can do exactly half a workout.", "For stress, the app looks at a rolling three-day average. A demanding afternoon matters less than several days of high stress. These Garmin signals only appear when available."],
    questions: [
      ask("You feel calm but stress is high. How could that happen?", "Your body may still be recovering", "Physical strain can show up when you feel calm.", "The watch knows your thoughts", "It uses physical signals.", "Stress measures workout minutes", "Activity duration is a different measure.", 1),
      ask("Which stress pattern matters most for readiness?", "Several high days", "The three-day average picks up sustained strain.", "One difficult phone call", "A brief spike may barely move the average.", "One low morning", "Low stress doesn’t trigger this deduction.", 0),
      ask("Body Battery peaked at 80 overnight and is 45 at lunch. Which value describes the peak?", "80", "The overnight high captures the recharge.", "45", "That’s the later value.", "35", "That’s the drop since the peak.", 2),
    ],
  },
  {
    id: "form", title: "Fitness, fatigue and form",
    intro: "Fitness tracks training load over several weeks. Fatigue responds faster to recent work. Subtract fatigue from fitness to get form, a clue to how fresh you might be.",
    prompt: "Keep fitness at 50. Add more recent training load.",
    steps: [
      ["50 fitness − 40 fatigue", "Form +10", "After lighter days you may feel fresh."],
      ["50 fitness − 55 fatigue", "Form −5", "Recent work is a little above your longer trend."],
      ["50 fitness − 75 fatigue", "Form −25", "Below −20, the load starts to lower readiness."],
    ],
    more: ["During a build, fatigue can climb faster than fitness. A negative number is common. On lighter days fatigue can fall quickly while fitness changes slowly.", "These numbers come from recorded training. Missing workouts can make you look fresher than you feel. Soreness and fatigue you report help fill in the picture."],
    questions: [
      ask("Fitness 60 and fatigue 72. What’s form?", "−12", "60 minus 72 is −12.", "+12", "Subtract fatigue from fitness.", "132", "That adds the two loads.", 2),
      ask("What usually falls faster during a lighter week?", "Fatigue", "Recent load changes faster.", "Fitness", "Fitness reflects a longer period.", "Both at the same rate", "They cover different time spans.", 1),
      ask("Your hardest session didn’t sync. What could happen?", "Form may look too fresh", "The recent load is missing.", "Your muscles recover instantly", "Your body still did the work.", "Form must be zero", "Other recorded sessions still count.", 0),
    ],
  },
  {
    id: "readiness", title: "What readiness means today",
    intro: "Readiness is Watts Next’s estimate of how much training makes sense today. It combines available recovery signals, recent work and your check-in. You can be very fit and still need an easy day.",
    prompt: "Start at 75 with sleep data and no other adjustments. Change your check-in.",
    steps: [
      ["Feeling average · no change", "75 · Ready", "The planned effort may fit. Check again as you warm up."],
      ["Feeling tired · minus 15", "60 · Easier", "Keep it conversational instead of pushing hard."],
      ["Sick or injured · minus 60", "15 · Rest", "Skip the session. Reporting illness or injury always puts the day in Rest."],
    ],
    more: ["In this example, 65 and up means ready, 45 to 64 suggests easing off, and below 45 suggests rest. Look at the reasons behind the score. Yesterday’s long run or strength work can still be in your legs.", "Tell the app how you feel, including soreness or fatigue. Without watch data, your own sleep report can help. Missing readings leave gaps, and a high score can’t rule out illness or injury."],
    questions: [
      ask("Readiness is 58. How could you adjust intervals?", "Swap them for easy movement", "58 falls in the easier band.", "Add another hard set", "The score suggests less strain.", "Double tomorrow’s work", "You don’t need to make up missed intensity.", 0),
      ask("Your watch looks good but you feel sick. What now?", "Report it and rest", "Symptoms matter even with good readings.", "Trust the watch alone", "Wearables can miss illness.", "Test yourself with sprints", "Hard efforts are a poor way to check illness.", 2),
      ask("No watch last night. What can still help?", "A sleep and feel check-in", "Your report adds information the watch missed.", "Enter a friend’s HRV", "Their range is personal.", "Assume perfect recovery", "Missing data leaves uncertainty.", 1),
    ],
  },
];
