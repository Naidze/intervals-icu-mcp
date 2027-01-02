import type { Question } from "./learntry.js";
import { weights } from "../readiness/readiness-v2.js";

interface Topic {
  id: string;
  title: string;
  intro: string;
  more: string[];
  /** The rider's own numbers on the Readiness page. */
  see?: { text: string; open: string };
  questions: [Question, Question, Question];
}

function ask(
  q: string,
  right: string,
  why: string,
  other: string,
  hint: string,
  last: string,
  tip: string,
  position: number,
): Question {
  const order = [1, 2];
  order.splice(position, 0, 0);
  return {
    q,
    a: [
      [right, why],
      [other, hint],
      [last, tip],
    ],
    order,
  };
}

const own = (part: string, text: string) => ({ text, open: "/readiness" + (part && "#" + part) });

export const wellness: Topic[] = [
  {
    id: "beats",
    title: "What is HRV?",
    intro:
      "Your heart isn’t a metronome. At 60 beats a minute, one gap between beats might be 970 milliseconds and the next 1,030. Heart rate variability (HRV) says how much those gaps change.",
    more: [
      "Two sets of nerves steer your heart. One speeds it up for effort and stress. The other slows it down for rest, and changes its timing with each breath. When rest is in charge the gaps vary more, so HRV goes up.",
      "Hard training, alcohol, a late meal, illness or a worry can all keep the first set busy overnight. That’s why HRV is measured while you sleep, when little else gets in the way.",
      "Most watches look at how much each gap differs from the one before, and sum it up in milliseconds (RMSSD). Apple Health uses a different sum (SDNN), so its numbers can’t be compared with Garmin’s.",
    ],
    questions: [
      ask(
        "Two people average 60 bpm. Can their HRV differ?",
        "Yes, the gaps can vary",
        "An average hides beat-to-beat changes.",
        "No, both average one second",
        "A short gap and a long one can average one second.",
        "Only during exercise",
        "Timing varies even during sleep.",
        1,
      ),
      ask(
        "You’re calm and breathing slowly. What do the gaps do?",
        "They vary more",
        "The nerves for rest change the timing with each breath.",
        "They become all the same",
        "Even gaps are more typical of strain.",
        "They stop changing with your breath",
        "Breathing shows most clearly when you’re relaxed.",
        0,
      ),
      ask(
        "Why measure HRV at night?",
        "Little else disturbs it",
        "Coffee, stairs and meetings all change it by day.",
        "Your heart only varies at night",
        "It varies all day. Nights are easier to compare.",
        "To measure your dreams",
        "It’s about comparing like with like.",
        2,
      ),
    ],
  },
  {
    id: "hrv",
    title: "Why your HRV is personal",
    intro:
      "Age, genes and training all shape your HRV. Two people can be equally fit with very different numbers. So yours only means something next to your own baseline: the range your nights usually fall in.",
    more: [
      "Watts Next needs at least 21 previous nights within the past 60 days to build your baseline. It compares both last night and your seven-day average with it, and the lower one counts. Two or three low nights in a row count for more.",
      "Much higher than usual isn’t a bonus. Some people see that when they’re very tired, so a night above your baseline earns no extra points.",
      "Stick with the same device and measurement routine where you can. Watches can calculate variability differently, so switching devices can shift the numbers.",
    ],
    see: own("hrv", "See your own HRV and baseline"),
    questions: [
      ask(
        "A friend gets 80 ms and you get 45 ms. What helps most?",
        "Your own baseline",
        "Your own history gives 45 ms meaning.",
        "The difference of 35 ms",
        "Different people have different baselines.",
        "A target of 80 ms",
        "Your friend’s number isn’t a training goal.",
        2,
      ),
      ask(
        "Your average is in your baseline, but last night was well below it. What counts?",
        "Last night, as the lower one",
        "The average moves slowly and can hide one low night.",
        "Only the average",
        "Both are checked, and the lower one counts.",
        "Neither, until tomorrow",
        "A low night can already lower today’s score.",
        1,
      ),
      ask(
        "Ten nights recorded and no HRV baseline yet. Why?",
        "More nights are needed",
        "The baseline takes at least 21 prior nights.",
        "The readings are too low",
        "The number of nights matters here.",
        "You need a fitness test",
        "A fitness test measures something else.",
        0,
      ),
    ],
  },
  {
    id: "rhr",
    title: "Resting heart rate (RHR)",
    intro:
      "RHR counts how many times your heart beats per minute while you’re at rest. A familiar number can be a useful clue. If your usual 52 rises to 59, your body may be working harder than usual.",
    more: [
      "Heat, dehydration, illness and a tough session can all raise RHR. Compare similar mornings, before coffee or activity. One reading can’t tell you the cause.",
      "Watts Next compares this morning with your average over the last four weeks. From 4 beats above it, readiness loses 10 points. From 7 above, it loses 20. A low RHR adds nothing.",
      "Look back over several days. If RHR stays up while HRV falls and you feel drained, take the pattern seriously.",
    ],
    see: own("rhr", "See your own resting heart rate"),
    questions: [
      ask(
        "Which reading is 4 bpm above a usual 58?",
        "62 bpm",
        "From 4 above your usual, it lowers readiness.",
        "54 bpm",
        "That’s four below.",
        "58 bpm",
        "That matches the baseline.",
        2,
      ),
      ask(
        "When is a useful time to compare your pulse?",
        "Before getting up each morning",
        "Similar conditions make changes easier to interpret.",
        "After different workouts",
        "Exercise changes your pulse.",
        "After a different amount of coffee",
        "Caffeine can affect the comparison.",
        0,
      ),
      ask(
        "Your RHR rose after a hot day. What do you know?",
        "It’s up, with several possible causes",
        "Check hydration, recent effort and how you feel.",
        "You’ve lost fitness",
        "One morning can’t establish that.",
        "You’re definitely ill",
        "Heat and dehydration can also raise it.",
        1,
      ),
    ],
  },
  {
    id: "sleep",
    title: "Sleep time, stages and score",
    intro:
      "Time asleep is the part of the night you actually slept. A sleep score combines several clues into a device’s estimate of sleep quality. The same eight hours in bed can produce very different nights.",
    more: [
      "You cycle through lighter sleep, deep sleep and REM (rapid eye movement) sleep. Watches estimate stages from signals like movement and pulse. Treat the minutes in each stage as approximate.",
      "Last night counts for about a fifth of your readiness. It starts from the sleep score, then loses points for each hour you slept less than you need. Without a score, the hours alone decide.",
    ],
    see: own("sleep", "See your own nights"),
    questions: [
      ask(
        "Nine hours in bed with two awake. How much sleep?",
        "Seven hours",
        "Subtract the time awake.",
        "Nine hours",
        "That’s time in bed.",
        "Eleven hours",
        "Awake time is already included.",
        0,
      ),
      ask(
        "Your watch reports 23 minutes of deep sleep. How precise is that?",
        "It’s an estimate",
        "The watch infers sleep stages from other signals.",
        "Exact to the minute",
        "A precise display can still be approximate.",
        "It measures only awake time",
        "Deep sleep is a sleep stage.",
        1,
      ),
      ask(
        "Six hours of sleep with a high score. What can still lower readiness?",
        "Short duration",
        "Duration and score can each count.",
        "Only the REM label",
        "The app looks at the hours too.",
        "Nothing with a high score",
        "The score doesn’t cancel a short night.",
        2,
      ),
    ],
  },
  {
    id: "debt",
    title: "Sleep debt and your sleep need",
    intro:
      "Sleep debt is the sleep you’ve missed over the last two weeks, next to what you need. One short night is easy to make up. An hour missing every night adds up quietly.",
    more: [
      "How much you need is personal too. Watts Next starts at 8 hours. Once it has seen enough good nights, with a high sleep score and HRV in your baseline, it learns your own number, between 7 and 9 hours. You can also set it yourself in Settings.",
      "Longer nights pay debt back, and so do naps your watch records. Nights without data are left out. Every night counts a little less each day: an hour missing adds a full hour the next morning, half an hour a week later and nothing after two weeks. Extra sleep fades the same way. So debt can also ease by itself. After hard training, a few low HRV nights or a build-up of debt, tonight’s suggestion gets longer, by an hour at most.",
    ],
    see: own("sleep-debt", "See your own sleep debt"),
    questions: [
      ask(
        "You missed an hour of sleep a week ago. How much of it still counts?",
        "About half an hour",
        "It counts a little less every day, and not at all after two weeks.",
        "The full hour",
        "Only the next morning. Then it starts to fade.",
        "Nothing",
        "Not yet. It takes two weeks to fade completely.",
        1,
      ),
      ask(
        "You’re 3 hours short by Friday. What helps?",
        "A few longer nights",
        "Extra sleep pays it back bit by bit.",
        "One more coffee",
        "It hides the tiredness. The debt stays.",
        "A hard workout to sleep better",
        "Hard work on little sleep makes you more tired.",
        0,
      ),
      ask(
        "A friend feels great on 7 hours. You need 8½. Who’s right?",
        "Both of you",
        "Sleep need differs from person to person.",
        "Your friend, less is tougher",
        "Needing less isn’t a skill you can train.",
        "You, everyone needs 8½",
        "Some need less and some need more.",
        2,
      ),
    ],
  },
  {
    id: "stress",
    title: "Stress and Body Battery",
    intro:
      "Garmin uses changes in beat timing at rest to estimate physical stress. A busy mind, illness or recovery from exercise can all show up. Body Battery estimates energy reserves as rest recharges you and activity and stress draw them down.",
    more: [
      "Watts Next looks at your level when you wake and how much you recharged overnight. By lunchtime the live value may be much lower. These are estimates on a 100-point scale, so a reading of 50 doesn’t mean you can do exactly half a workout.",
      "For stress, the app averages the last three full days and adds the stress Garmin saw while you slept. A demanding afternoon matters less than several days of high stress. Both need a Garmin watch. Without one they’re left out of your score.",
    ],
    see: own("stress", "See your own stress"),
    questions: [
      ask(
        "You feel calm but stress is high. How could that happen?",
        "Your body may still be recovering",
        "Physical strain can show up when you feel calm.",
        "The watch knows your thoughts",
        "It uses physical signals.",
        "Stress measures workout minutes",
        "Activity duration is a different measure.",
        1,
      ),
      ask(
        "Which stress pattern matters most for readiness?",
        "Several high days",
        "The three-day average picks up sustained strain.",
        "One difficult phone call",
        "A brief spike may barely move the average.",
        "One low morning",
        "Low stress helps your score.",
        0,
      ),
      ask(
        "Body Battery was 80 when you woke and is 45 at lunch. Which one counts for readiness?",
        "80",
        "The level at wake-up shows how well you recharged.",
        "45",
        "That’s what your morning used up.",
        "35",
        "That’s the drop since you woke.",
        2,
      ),
    ],
  },
  {
    id: "recovery",
    title: "Recovery time after a workout",
    intro:
      "Recovery time estimates how many hours your body needs after a workout. An easy hour takes about half a day. A hard or very long session can take one to three days.",
    more: [
      "Watts Next works it out from how long the session was, how hard it was and its load. Strength sessions count as well. The clock starts when you finish, and workouts close together add up, to 72 hours at most.",
      "It isn’t a ban on training. An easy day while the clock runs is fine and often feels good. It’s a reason to leave the next hard session until it’s nearly done. Sleep and food decide how fast you really recover.",
    ],
    questions: [
      ask(
        "20 hours of recovery left. What fits today?",
        "Something easy, or rest",
        "Easy work doesn’t get in the way much.",
        "Your hardest intervals",
        "They go better when the clock has nearly run out.",
        "Nothing at all, not even a walk",
        "Moving gently is fine.",
        1,
      ),
      ask(
        "You do a second workout before the first has worn off. What happens?",
        "The hours add up",
        "Both still need recovering from.",
        "The clock starts again from zero",
        "What was left from the first still counts.",
        "Only the harder one counts",
        "Each one adds its own hours.",
        2,
      ),
      ask(
        "Which one usually needs the longest?",
        "Four steady hours",
        "Long sessions cost a lot, also when they feel fine.",
        "An easy hour",
        "That’s gone by the next morning.",
        "An hour of hard intervals",
        "It’s a lot, but four hours are usually more.",
        0,
      ),
    ],
  },
  {
    id: "form",
    title: "Fitness, fatigue and form",
    intro:
      "Fitness tracks training load over several weeks. Fatigue responds faster to recent work. Subtract fatigue from fitness to get form, a clue to how fresh you might be.",
    more: [
      "During a build, fatigue can climb faster than fitness. A negative number is common. On lighter days fatigue can fall quickly while fitness changes slowly.",
      "These numbers come from recorded training. Missing workouts can make you look fresher than you feel. Soreness and fatigue you report help fill in the picture.",
    ],
    see: own("form", "See your own form"),
    questions: [
      ask(
        "Fitness 60 and fatigue 72. What’s form?",
        "−12",
        "60 minus 72 is −12.",
        "+12",
        "Subtract fatigue from fitness.",
        "132",
        "That adds the two loads.",
        2,
      ),
      ask(
        "What usually falls faster during a lighter week?",
        "Fatigue",
        "Recent load changes faster.",
        "Fitness",
        "Fitness reflects a longer period.",
        "Both at the same rate",
        "They cover different time spans.",
        1,
      ),
      ask(
        "Your hardest session didn’t sync. What could happen?",
        "Form may look too fresh",
        "The recent load is missing.",
        "Your muscles recover instantly",
        "Your body still did the work.",
        "Form must be zero",
        "Other recorded sessions still count.",
        0,
      ),
    ],
  },
  {
    id: "readiness",
    title: "What readiness means today",
    intro:
      "Readiness is Watts Next’s estimate of how much training makes sense today. It combines available recovery signals, recent work and your check-in. You can be very fit and still need an easy day.",
    more: [
      "65 and up means ready, 45 to 64 suggests easing off, and below 45 suggests rest. Look at the reasons behind the score. Yesterday’s long run or strength work can still be in your legs.",
      "Tell the app how you feel, including soreness or fatigue. Without watch data, your own sleep report can help. Missing readings leave gaps, and a high score can’t rule out illness or injury.",
    ],
    see: own("", "See today’s readiness"),
    questions: [
      ask(
        "Readiness is 58. How could you adjust intervals?",
        "Swap them for easy movement",
        "58 falls in the easier band.",
        "Add another hard set",
        "The score suggests less strain.",
        "Double tomorrow’s work",
        "You don’t need to make up missed intensity.",
        0,
      ),
      ask(
        "Your watch looks good but you feel sick. What now?",
        "Report it and rest",
        "Symptoms matter even with good readings.",
        "Trust the watch alone",
        "Wearables can miss illness.",
        "Test yourself with sprints",
        "Hard efforts are a poor way to check illness.",
        2,
      ),
      ask(
        "No watch last night. What can still help?",
        "A sleep and feel check-in",
        "Your report adds information the watch missed.",
        "Enter a friend’s HRV",
        "Their range is personal.",
        "Assume perfect recovery",
        "Missing data leaves uncertainty.",
        1,
      ),
    ],
  },
  {
    id: "score",
    title: "How your score adds up",
    intro:
      "Readiness is one score out of 100, made of seven parts. Sleep and HRV weigh the most. Each part adds what it earned, so one bad number rarely spoils a good morning.",
    more: [
      `With everything measured, last night’s sleep and HRV can each add ${weights.sleep}. Body Battery and workout recovery add up to ${weights.battery} each. Recent sleep, training load and stress add up to ${weights.stress} each.`,
      "Then comes what only you know. Feeling tired takes 15 points off and exhausted 30, while feeling great adds 8. Sore legs or a raised resting heart rate take some off too. If you say you’re sick, the score can’t go above 44, whatever your watch says.",
      "A part without data is left out, and the others count for more. With only a few left, the score stays closer to the middle. On Readiness you can open how today’s score was worked out.",
    ],
    see: own("", "See how yours adds up today"),
    questions: [
      ask(
        "Great sleep, but HRV is below your baseline. What happens?",
        "The score goes down",
        "HRV adds less and the other parts still count.",
        "The score goes to zero",
        "One part can only take away its own share.",
        "Nothing, sleep makes up for it",
        "Each part counts on its own.",
        0,
      ),
      ask(
        "All your numbers look great, but you report a cold. Your score?",
        "44 at most",
        "Being sick means rest, whatever the numbers say.",
        "Around 90",
        "How you feel outranks the watch here.",
        "Exactly 50",
        "It’s held at 44 or lower, which means rest.",
        2,
      ),
      ask(
        "You have no Body Battery. What does the score do?",
        "Leaves it out",
        "The other parts share its weight.",
        "Counts it as zero",
        "Missing is not the same as bad.",
        "Waits until you buy a Garmin",
        "It works with what you have.",
        1,
      ),
    ],
  },
];
