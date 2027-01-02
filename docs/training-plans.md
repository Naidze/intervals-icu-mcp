# Training plans: what the well-known ones have in common

Watts Next builds plans from rules. This note is the research behind those rules. I looked at about two dozen widely used cycling plans and coaching methods, wrote down how each one is built (phases, how hard sessions are spread, key workouts, progression, recovery, volume), and turned what they agree on into the goal profiles in `src/watts/methods.js`. Both the rule builder (`plan.js`) and the AI coach's prompt (`rulesPrompt()`) use those profiles.

All descriptions are summaries of each plan's structure in my own words. No workouts are copied from them. The library's workouts are our own, built from structures that are common to all coaching (for example "2 × 20 min just under FTP" or "30 s on, 15 s off").

## The plans and methods

| # | Plan or method | Goal | How it's built |
| --- | --- | --- | --- |
| 1 | TrainerRoad Sweet Spot Base | FTP and aerobic base | Two 6-week blocks. Most hard work is long sweet spot (88-94% FTP) intervals that get longer each week, plus some threshold and VO2max later. Three volume levels, from 3 to 6 rides a week, with 2 to 3 hard days at the lower levels. Week 6 of each block is lighter. Tests at the start. |
| 2 | TrainerRoad Traditional Base | Aerobic base | Mostly Z2 endurance and tempo, no hard intervals. Long rides grow. Suits riders with plenty of time. |
| 3 | TrainerRoad Build (sustained, general, short power) | FTP and race fitness | 8 weeks. Threshold, over-unders and VO2max with 3 hard days a week, recovery around weeks 4 and 8. The three versions lean on long climbs, a mix, or short punchy efforts. |
| 4 | TrainerRoad Specialty (century, climbing road race, crit, TT, gran fondo) | One event type | 8 weeks of the efforts that event needs, then a taper. Volume drops a little, intensity becomes very specific. |
| 5 | TrainerRoad Polarized | Base and FTP | Most sessions are pure endurance; one or two hard days with long VO2max or threshold efforts; little in between. |
| 6 | Zwift FTP Builder | FTP, beginners to intermediate | 6 weeks, mostly short sessions under an hour: sweet spot and threshold that build week to week, with an easy last week. |
| 7 | Zwift Build Me Up | All-round fitness | 12 weeks in base, build and peak style blocks: endurance and tempo, then sweet spot and threshold, then VO2max and anaerobic. Ramp test at the start and end. |
| 8 | Zwift Gran Fondo and long-ride plans | Long events | Long weekend endurance rides that grow, tempo and sweet spot midweek, and fuelling practice. |
| 9 | Zwift race and crit plans | Racing | Short, very hard sessions: VO2max, anaerobic repeats, surges and sprints on top of a short base. |
| 10 | Zwift Back to Fitness, short-session plans | Fitness and weight loss for beginners | Frequent short rides, mostly easy with short tempo and sweet spot pieces, slow progression. |
| 11 | Carmichael, The Time-Crunched Cyclist | Fitness with 6 h a week or less | About 4 rides a week, almost all with structure. Short threshold-type efforts, climbing repeats with low cadence, over-unders and short VO2max power intervals. Programs of around 8 to 11 weeks, then a break. The idea: when time is short, intensity carries the training load, so recovery matters even more. |
| 12 | Friel, The Cyclist's Training Bible | Racing and events | Classic periodisation: base 1-3, build 1-2, peak, race, then transition. 3 weeks of load and 1 recovery week. Base builds aerobic endurance, force (low cadence, hills) and speed skills; build adds muscular endurance, anaerobic endurance and power for the target event. |
| 13 | Friel, Fast After 50 | Older riders | Same structure, but shorter load blocks or more recovery, strength work kept all year, and some high intensity all year round. |
| 14 | Allen and Coggan, Training and Racing with a Power Meter | All goals | Power zones (the 7 levels our zones are based on), training load (TSS) and fitness/fatigue/form (CTL/ATL/TSB). Fitness (CTL) should rise about 3-7 per week; faster than ~8 is risky. Periodise from more volume to more intensity. |
| 15 | Seiler, polarised 80/20 | Endurance performance | About 80% of sessions easy (below the first threshold), about 20% hard; very little in the middle. Long hard intervals such as 4 × 8 min with 2 min rest gave the best results in his interval studies. |
| 16 | Rønnestad, 30/15s and block periodisation | VO2max and FTP | Short intervals such as 3 sets of 13 × (30 s hard, 15 s easy) pile up time near VO2max. Block periodisation: a week with several VO2max sessions, then weeks with one, for trained riders. |
| 17 | Pyramidal distribution (what most pros and amateurs actually ride) | All goals | Most time easy, a fair amount of tempo and sweet spot, less above threshold. Often better than strict polarised for riders with little time. |
| 18 | British Cycling sportive plans (beginner, intermediate, advanced) | Sportives and gran fondos | 12 to 24 weeks. Long rides that grow toward most of the event's length, structured midweek rides, a lighter week every 4th week, a taper of 1-2 weeks. Fuelling and pacing practice on the long ride. |
| 19 | British Cycling 8-week base and peak plans | Base and road events | 8-week blocks by hours per week. Base: endurance, tempo and skills; peak: event-specific intensity with a taper. |
| 20 | Wahoo SYSTM (Sufferfest) | All goals, by rider type | A 4-number test (sprint power, 1-min, 5-min and FTP) sets the targets. Plans by goal and rider type; usually 3 hard days a week on low volume, with recovery and yoga days. Tests at the start of a block. |
| 21 | JOIN | All goals | Adaptive: a goal and your available time per day give a periodised plan; workouts are swapped and rescheduled daily from your feedback, rides and recovery. The model for how `/watts-next` adapts. |
| 22 | Sweet spot training (Coggan, popularised by FasCat and others) | FTP with limited time | Long blocks at 88-94% FTP give a lot of training for the fatigue they cause. Work grows from about 2 × 15 to 2 × 30 min and longer. |
| 23 | TrainingPeaks Annual Training Plan | Events | Plans weekly training load backward from the event, rising 3 weeks and dropping 1, then a taper that lets form (TSB) rise to about +5 to +25 on the day. |
| 24 | Cycling Weekly and GCN beginner and weight-loss plans | Weight loss and fitness | Ride more often (4 to 6 days), mostly steady endurance, one or two interval sessions to lift fitness, a long weekend ride. Fuel the hard days; don't diet hard on training days. |
| 25 | Track and road sprint training (British Cycling, common coaching) | Sprinting | Short all-out sprints (6-30 s) with full recovery (several minutes), standing starts and big-gear starts for torque, lead-out efforts, repeated sprints when tired. Done on fresh legs, 1-2 times a week, on top of a solid aerobic base. |

## What they agree on

1. **Phases.** Almost every plan goes from more volume and lower intensity (base) to more intensity (build) to the most goal-specific work (peak or specialty), then a taper before an event. Base takes about 40-50% of the time, build 35-40%, peak 15-25%. Goals without an event (fitness, FTP) still use the same progression, ending with a test.
2. **Recovery.** 3 weeks of load and 1 easier week is the common default (Friel, TrainerRoad, British Cycling, TrainingPeaks). Recovery weeks keep a little intensity, just less of it.
3. **Hard days.** 2 hard days a week is the norm for most riders, 3 for experienced riders with enough time, 1 in base for those with plenty of time. Never two hard days back to back for amateurs. The day after a hard day is easy.
4. **How intensity is spread.** About 80% of riding time easy. Riders with lots of time do best close to polarised (Seiler); riders with little time get more out of sweet spot and threshold (pyramidal, Carmichael, sweet spot plans).
5. **Time-crunched.** With about 6 hours a week or less, most rides carry structure, and 2 hard days fit even into 3 riding days, as long as they aren't back to back (Carmichael, Zwift and TrainerRoad low-volume plans).
6. **Progression.** Intervals get longer before they get harder (sweet spot 3 × 10 to 2 × 30), and load rises about 5-10% a week, inside the 3-up, 1-down rhythm.
7. **Long ride.** For long events it grows through base toward most of the event's duration, and in build and peak it gets tempo or sweet spot inside it (practice at riding hard when tired).
8. **Specific work by goal.**
   - FTP: sweet spot, threshold, over-unders, VO2max to lift the ceiling. Test at the start of each block.
   - Base: lots of Z2, long ride grows, one hard day, polarised hard sessions such as 4 × 8 min.
   - Weight loss: frequency and steady time first, upper Z2, one or two interval days. No fasted hard sessions.
   - Climbing: long sweet spot and threshold, low-cadence work, climb simulations with surges, VO2max at 4-6 min.
   - Sprint: short sprints with full recovery on fresh legs, standing and big-gear starts, anaerobic 30 s-2 min efforts, sprints in endurance rides. Test with a power profile (1, 5, 20 min).
   - Gran fondo: long rides with tempo and a sweet spot finish, sweet spot and tempo midweek, fuelling.
   - Road race: threshold, repeated VO2max (30/15s, 40/20s), attacks and surges.
   - Criterium: anaerobic repeats, accelerations, bridge-and-hold efforts, repeated sprints.
   - Time trial: long steady threshold and sweet spot, even pacing.
   - Hill climb or mountain event: like climbing, with more threshold near the event.
9. **Taper.** 1 week for short plans, 2 for long ones. Rides get shorter, a little intensity stays, openers the day before.
10. **Level.** Beginners: shorter, fewer hard sessions (at most 2), longest ride capped lower. Advanced riders: one more hard session in build and peak with 5+ riding days, longer long rides.

## How this became the rules

Each goal is a profile in `src/watts/methods.js`:

| Profile | Phases (base / build / peak) | Key sessions by phase | Endurance twist | Notes |
| --- | --- | --- | --- | --- |
| Fitness | 45 / 35 / 20 | sweet spot, tempo → sweet spot, threshold, VO2max → threshold, VO2max | tempo in the long ride (build) | ends with an FTP test |
| Aerobic base | 65 / 35 / none | tempo, sweet spot → VO2max, threshold (polarised) | cadence drills | hard time at most 50% |
| Lose weight | 50 / 50 / none | tempo, sweet spot → sweet spot, VO2max, tempo | upper Z2; tempo in the long ride | hard time at most 50% |
| Raise FTP | 40 / 40 / 20 | sweet spot, tempo → threshold, sweet spot, VO2max → threshold, VO2max | none | tests at the start of build and at the end; prefers over-unders, 2 × 20 |
| Climb better | 40 / 40 / 20 | tempo, sweet spot → sweet spot, threshold, VO2max → threshold, VO2max | low cadence; tempo and sweet spot finish in the long ride | prefers climb simulations, low-cadence work |
| Sprint faster | 35 / 40 / 25 | sweet spot, sprint, tempo → sprint, anaerobic, VO2max | bursts, then sprints in endurance rides | ends with a power profile test |
| Gran fondo | 45 / 35 / 20 + taper | sweet spot, tempo → sweet spot, tempo, threshold → threshold, sweet spot | tempo, then sweet spot finish in the long ride | longest ride up to 4 h for advanced riders |
| Road race | 40 / 35 / 25 + taper | → threshold, VO2max → VO2max, anaerobic, threshold | bursts | prefers attacks, surges, 30/15s |
| Criterium | 35 / 40 / 25 + taper | → VO2max, anaerobic → anaerobic, sprint, VO2max | bursts, sprints | prefers crit simulation, bridge-and-hold, repeated sprints |
| Hill climb | 40 / 35 / 25 + taper | like Climb better | low cadence |  |
| Time trial | 40 / 35 / 25 + taper | → sweet spot, threshold → threshold, VO2max | none | prefers long continuous efforts, TT pacing |

Shared rules for every profile: a recovery week every 4th week; hard-day limit per week by phase, level and riding days (`hardCapFor`); never two hard days in a row (also Sunday to Monday); no hard ride on or the day after a strength day, and rides on strength days at most 60 min and easy; difficulty rises through each phase and drops in recovery weeks (`targetLevel`); up to 6 hours a week counts as time-crunched.

New library workouts for these goals: endurance rides with sprints (60, 90, 120 min), long upper Z2 (2 h 30, 3 h), low-cadence endurance 60, endurance 2 h 30 with a sweet spot finish, endurance 75 with tempo, climbing repeats 4 × 8 at low cadence, low-cadence tempo 3 × 15, hill VO2max 5 × 5 seated and standing, long climb 2 × 25, 30/15s 3 × 13, big-gear sprints, lead-out sprints, repeated sprints, sprinting on tired legs, bridge and hold, TT pacing 60 and TT efforts 2 × 20.

The AI coach gets the same profile as text (`rulesPrompt(plan)`), and its picks are checked against the same limits, so an AI-built plan can't break them.

## Sources

- TrainerRoad: [training plans](https://www.trainerroad.com/cycling-training-plans), [all plans](https://www.trainerroad.com/all-cycling-training-plans), [Base, Build, Specialty overview](https://support.trainerroad.com/hc/en-us/articles/115005942646-Base-Build-Specialty-Overview), [periodisation](https://www.trainerroad.com/blog/training-periodization-macro-meso-microcycles-of-training/), [training philosophy](https://www.trainerroad.com/blog/?p=75773)
- Zwift: [cycling training plans](https://www.zwift.com/news/33146-zwift-cycling-training-plans), [training plans explained](https://zwift.com/news/20036-zwift-training-plans/), [Cyclingnews beginner's guide](https://www.cyclingnews.com/features/zwift-training-plans/)
- Carmichael Training Systems: [Time-Crunched Cyclist training](https://trainright.com/learn/cycling/time-crunched-cyclist/); Chris Carmichael, _The Time-Crunched Cyclist_
- Joe Friel, _The Cyclist's Training Bible_ and _Fast After 50_; [Friel's plans on TrainingPeaks](https://www.trainingpeaks.com/training-plans/cycling/road-cycling/tp-143294/bike-road-racing-base-period-under-50-8-13hpw-hr-monitor-12-weeks)
- Hunter Allen and Andrew Coggan, _Training and Racing with a Power Meter_
- Seiler and colleagues on interval length and intensity distribution: [Frontiers in Physiology 2015](https://www.frontiersin.org/journals/physiology/articles/10.3389/fphys.2015.00295/pdf), [PMC4621419](https://pmc.ncbi.nlm.nih.gov/articles/PMC4621419/)
- British Cycling: [sportive training plans](https://britishcycling.org.uk/sportives/article/sp20130905--British-Cycling-Sportive-Training-Plans-0), [8-week base plan](https://trainingpeaks.com/training-plans/cycling/tp-345613/british-cycling-8-week-base-training-plan-beginner-6-8-hours-per-week), [12-week gran fondo plan](https://www.trainingpeaks.com/training-plans/cycling/road-cycling/tp-240387/2020-21-british-cycling-12-week-sportive-gran-fondo-plan)
- Cycling Weekly: [beginner plan](https://www.cyclingweekly.com/fitness/training/cycling-training-plan-beginner-153317), [10-week plans](https://www.cyclingweekly.com/fitness/training/cycling-training-plans-153049), [time-crunched tips](https://www.cyclingweekly.com/fitness/time_crunched_gains), [polarised training](https://www.cyclingweekly.com/fitness/training/have-you-been-doing-polarized-training-wrong-heres-a-better-way-for-cycling-gains)
- Wahoo SYSTM (4DP), JOIN (join.cc), TrainingPeaks Annual Training Plan, Rønnestad's 30/15 studies, Stöggl and Sperlich on intensity distribution: summarised from general knowledge of these methods.
