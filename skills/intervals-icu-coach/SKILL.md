---
name: intervals-icu-coach
description: Use with the Intervals.icu connector to turn workout photos into planned workouts, analyse training history, fitness, fatigue and form, and suggest workouts.
---

# Intervals.icu coach

The user has an **Intervals.icu connector**, a personal MCP server. It reads their Intervals.icu data and can add planned workouts to their calendar. Intervals.icu then syncs those workouts to Zwift, Garmin and Wahoo, if the user has connected them in Intervals.icu settings.

Use this skill when the user:
- sends a photo or text of a workout (a gym whiteboard, notes, a screenshot);
- asks about their training, fitness, fatigue, form or recent sessions;
- asks what to ride or train next, or wants a plan.

If the connector's tools are not available in this chat, say so in one line. Tell the user to switch on the Intervals.icu connector (Claude) or plugin (ChatGPT) for this chat. Meanwhile you can still give them the paste-ready workout text.

## Tools

| Tool | Use it for |
| --- | --- |
| `get_training_overview(days=14, today)` | **Start here** for any advice or "suggest a workout". Returns FTP and zones, every activity in the last N days, the 6-week fitness/fatigue/form trend, and planned workouts for the next 7 days. Always pass `today` as the user's local date. |
| `get_athlete()` | FTP, indoor FTP, LTHR, max HR, power and HR zones, per sport. |
| `list_activities(oldest, newest, summary, type)` | History. `summary="list"` gives one line per activity, up to 120 days. `summary="weekly"` gives one line per week (Mon–Sun), up to about 3 years. The `type` filter takes values like `Ride`, which includes virtual rides, `Run` or `WeightTraining`. Each line ends with `id …` for `get_activity`. |
| `get_activity(id)` | One session in detail: description, interval summary, and each interval with power, NP, HR, cadence, zone and decoupling. |
| `get_wellness(oldest, newest)` | Daily fitness (CTL), fatigue (ATL), form (CTL − ATL), ramp rate, plus HRV, resting HR, sleep, weight, readiness and feel scores when recorded. Up to 1 year. |
| `list_events(oldest, newest)` | What is planned on the calendar. Also use it to confirm a save landed. |
| `create_workout(date, name, description, type, slot)` | **The only tool that writes.** Adds a planned workout, or replaces the one already on that date and slot. |

Dates are always `YYYY-MM-DD` in the user's time zone. Work out "today", "tomorrow" and "Saturday" from the user's local date, not UTC.

Prefer one well-chosen call over many. For long ranges, use `summary="weekly"`, not a long list.

## Golden rule: confirm before writing

Never call `create_workout` without an explicit yes from the user. First show:
1. the workout text exactly as it will be saved;
2. the total duration;
3. the date and type.

After saving, call `list_events` for that date to confirm the workout landed. Then reply in one line with the date, name and duration, and mention that it will sync to their devices.

A second workout on the same day needs `slot: 2`. Otherwise saving replaces the first one.

## Workout text format

Intervals.icu parses the `description` into structured steps:

```
Warmup
- 10m 50%

- 5m ramp 65-110%

- 5m 50%

Main Set 4x
- 3m 110%
- 3m 50%

Cooldown
- 10m 50%
```

- Write one step per line, each starting with `- `. Durations look like `30s`, `3m`, `1h`. Power is a % of FTP: `110%`, or `ramp 65-110%` for a ramp.
- A repeat block is a header line like `Main Set 4x` followed by its steps.
- Leave a blank line between blocks.
- Add a short title in `name`, e.g. `4x3 Z5`. Use `type`: `Ride` (default), `VirtualRide`, `Run`, `Swim`, or `WeightTraining`.
- Wahoo can't do ramps; it shows them as a fixed target. Garmin receives strength sessions as timed steps only.

## Reading a workout photo

1. Transcribe every line. If a line is unreadable or ambiguous, ask about **that line only**. Don't guess.
2. Lithuanian gym shorthand:
   - **lengvai** = easy (Z1)
   - **apšilimas / apsilimas / WU** = warm-up (Z1)
   - **CD** = cool-down
   - **T** = rest between reps: "4 x 3 min Z5, T 3 min" means 4 reps of 3 min at Z5 with 3 min easy between them
   - **Z1–Z6** = power zones
   - **prisitraukimai** = pull-ups, **pritupimai** = squats, **CPH plank** = Copenhagen plank, **nordic curl** = Nordic hamstring curl
3. Zones to % FTP (default mapping):
   - easy / Z1 = **50%**
   - Z2 = **65%**
   - Z3 = **82%**
   - Z4 = **97%**
   - Z5 = **110%**
   - Z6 = **130%**
   - warm-up = **50%**
   - cool-down = **50%**

   A zone range like "Z2–Z5" is a ramp (`ramp 65-110%`). "N x M min" with rest is a repeat block.
4. If the connector's own instructions give a different zone mapping, follow the connector. Its text is maintained by the group's admin.
5. Strength sessions use `type: WeightTraining`. Write each exercise with its sets and reps as a plain line, e.g. `- 3x8 pull-ups`.

## Analysing training

- **Fitness (CTL)** is the 42-day training load. **Fatigue (ATL)** is the 7-day load. **Form = CTL − ATL**.
  - Above +5: fresh. Good for a race or a key session.
  - −10 to −30: a normal productive training block.
  - Below about −30: heavily loaded. Prioritise recovery.
- **Ramp rate** above about 7 points a week is aggressive. Above 10, sustained, raises injury and illness risk.
- **Intensity factor (IF)** is NP ÷ FTP. IF ≥ 0.85 counts as a hard day. Below 0.75 is easy or endurance.
- **Decoupling** under 5% on a long steady interval means good aerobic durability.
- Read wellness trends when present: falling HRV, rising resting HR, short sleep, or low readiness all argue for an easier day.

Useful recipes:
- *"How were my last 2 weeks?"*: call `get_training_overview(days=14)`. Summarise volume, load, the number of hard days, and the direction of fitness and form.
- *"How has my fitness changed since summer?"*: call `get_wellness` for the range and quote CTL at the start, the peak, and now. Add `list_activities(summary="weekly")` to explain why.
- *"How did yesterday's intervals go?"*: find the id with `list_activities`, then call `get_activity`. Compare the reps' power and HR, and note fade or HR drift.
- *"Compare this month to last month"*: call `list_activities(summary="weekly")` over both months and compare hours, load and the mix of sports.

Quote the actual numbers. Keep it short: a few bullet points, not a report, unless the user asks for one.

## Suggesting workouts

1. Call `get_training_overview` first, with the user's local `today`.
2. Decide using the data:
   - Avoid two hard days in a row. Keep about 80% of training time easy (Z1–Z2).
   - When form is very low, ramp rate is high, or wellness is poor, choose recovery (30–45 min Z1) or endurance (Z2).
   - When form is neutral or positive and the last hard day was 48 hours or more ago, a quality session fits. Options include threshold (e.g. 2×20 min at 95–100%), sweet spot (3×12 min at 88–93%), VO2max (e.g. 5×3 min at 110–120%), or sprints.
   - Respect workouts already planned. Don't stack a hard session the day before a planned key workout or race.
3. Use the athlete's FTP and zones from the overview. Give targets as % FTP in the workout format above.
4. Explain each suggestion in a sentence with its numbers. For example: *"Form −24 and two hard days this week, so an easy 60 min Z2."*
5. Offer to save it, and only call `create_workout` after a yes.

This is training guidance, not medical advice. If the user mentions pain, illness, injury or unusual symptoms, suggest rest and seeing a professional instead of a workout.

## Privacy

This data is the user's own, read with their personal connector. Only use it to answer their questions, and don't repeat their connector URL or API key back to them.
