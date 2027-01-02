// Strength and mobility sessions from the library, and putting one on a day. Each exercise in a session is a list of
// options, best first: the rider gets the first one their equipment allows (the last always needs none).
// A strength session makes its day a strength day (no ride, no hard ride the next day, as with the rider's own
// coach's days); mobility adds no load and moves nothing.

import type { OwnItem } from "../phone/apptypes.js";
import { intervals } from "../../intervals/api.js";
import { isStrengthDay } from "../plan/adapt.js";
import { KIT, KITS, exerciseById, hasKit, type Exercise, type Kit } from "./exercises.js";
import { makeStrength } from "../plan/manage.js";
import { weekOf } from "../plan/planweeks.js";
import { logName, logText, type LogItem, secsText } from "./gymtext.js";
import type { Day, Env, Plan } from "../../types.js";

export type GymKind = "strength" | "mobility";
/** [options, sets, reps or seconds held, rest in seconds] */
type Slot = [string[], number, number, number];
export interface GymSession {
  id: string;
  kind: GymKind;
  n: string;
  cat: string;
  /** Who it's for. */
  sport: "ride" | "run" | "both";
  about: string;
  x: Slot[];
  /** What it is all about: its exercises stay in even when the rider hasn't ticked it, and the pages say so. */
  needs?: Kit[];
  /** The rider's own session (ownStore below): its exercises as they set them. `x` is empty then, nothing is swapped. */
  own?: OwnItem[];
  /** Given by their physio: goes on a day like mobility, and beside it. The coach leaves it alone. */
  physio?: boolean;
}
/** One exercise as the rider does it. */
export interface GymItem {
  x: Exercise;
  sets: number;
  reps: number;
  rest: number;
  /** What it stands in for, when the rider doesn't have the equipment. */
  instead: Exercise | null;
  /** The rider's own words: a weight, or what the physio said. */
  note?: string;
}

export type { OwnItem };

export const GYM_CATS: Record<GymKind, [string, string, string][]> = {
  strength: [
    ["start", "Getting started", "Lighter sets to learn the moves. Two or three weeks of these before anything heavy."],
    [
      "heavy",
      "Heavy",
      "Few reps with a weight that feels hard, long rests. Twice a week for about three months works best.",
    ],
    ["keep", "In season", "Short sessions that hold the strength you built. One a week is enough."],
    ["power", "Power", "Jumps and fast lifts while you're fresh. Never the day before a hard ride or run."],
    ["core", "Core", "Trunk and hips, mostly without equipment. Fits after an easy ride or run."],
    ["feet", "Calves and feet", "The parts that take the most load when you run."],
    ["whole", "Whole body", "Legs and upper body together."],
    ["ball", "With a ball", "The big gym ball for balance, the small heavy medicine ball for power. Good at home."],
  ],
  mobility: [
    ["before", "Before you go", "Moving, not holding: long stretches come afterwards."],
    ["after", "After a session", "Easy holds for the parts that worked most."],
    ["calm", "Wind down", "Slow and quiet, for the evening."],
    ["long", "Long sessions", "Half an hour to an hour, best on an easy or rest day."],
    [
      "roll",
      "Foam rolling",
      "Slow rolling, about a minute and a half for each muscle. It eases soreness and loosens you up for a while.",
    ],
  ],
};

const SQUAT = ["backsquat", "goblet", "legpress", "splitsquat", "lunge"],
  HINGE = ["rdl", "dbrdl", "legcurl", "ballcurl", "slrdl"],
  PULL = ["row", "bentrow", "cablerow", "bandpull", "superman"],
  PUSH = ["pushup"],
  STEP = ["stepup", "dbsplit", "lunge", "wallsit"],
  SIDE = ["clam", "sideleg"];
type Raw = [id: string, name: string, cat: string, sport: GymSession["sport"], about: string, x: Slot[], needs?: Kit[]];
const STRENGTH: Raw[] = [
  [
    "ten-start",
    "Ten-minute starter",
    "start",
    "both",
    "Four moves, no equipment. A good first one.",
    [
      [["airsquat"], 2, 12, 30],
      [["gluteb"], 2, 12, 30],
      [["kneepush"], 2, 8, 30],
      [["plank"], 2, 30, 20],
    ],
  ],
  [
    "learn",
    "First weeks",
    "start",
    "both",
    "Lighter sets to learn the moves and let your tendons adapt.",
    [
      [["goblet", "ballwall", "airsquat"], 3, 12, 60],
      [["dbrdl", "gluteb"], 3, 10, 60],
      [["row", "bandpull", "kneepush"], 3, 10, 60],
      [["calf2"], 2, 15, 45],
      [["birddog"], 2, 10, 40],
    ],
  ],
  [
    "learn-legs",
    "Single-leg basics",
    "start",
    "both",
    "One leg at a time, to even out left and right before you add weight.",
    [
      [["lunge"], 3, 8, 60],
      [["bridge"], 2, 10, 45],
      [["stepdown", "sideleg"], 2, 8, 45],
      [["sideplank"], 2, 25, 30],
      [["deadbug"], 2, 10, 40],
    ],
  ],
  [
    "heavy",
    "Strong legs",
    "heavy",
    "ride",
    "Heavy, few reps. The kind of strength work cyclists gain most from.",
    [
      [SQUAT, 4, 5, 150],
      [HINGE, 3, 6, 120],
      [STEP, 3, 6, 90],
      [["calf"], 3, 10, 45],
      [["plank"], 3, 40, 40],
    ],
  ],
  [
    "heavy-30",
    "Strong legs, half an hour",
    "heavy",
    "ride",
    "The three that matter most, with proper rests.",
    [
      [SQUAT, 4, 5, 150],
      [HINGE, 3, 6, 120],
      [["calf"], 2, 10, 45],
    ],
  ],
  [
    "heavy-run",
    "Heavy for runners",
    "heavy",
    "run",
    "Strong legs and calves cost less energy at every pace.",
    [
      [["backsquat", "dbsplit", "splitsquat", "lunge"], 3, 5, 150],
      [["deadlift", "dbrdl", "slrdl"], 3, 5, 120],
      [["calf"], 4, 8, 60],
      [["soleus"], 3, 12, 45],
      [["sideplank"], 2, 40, 30],
    ],
  ],
  [
    "glutes",
    "Glutes first",
    "heavy",
    "both",
    "For power that comes from the hips, and knees that stay happy.",
    [
      [["thrust", "ballthrust", "bridge"], 4, 6, 120],
      [["goblet", "splitsquat", "lunge"], 3, 8, 90],
      [["dbrdl", "rdl", "ballcurl", "hamwalk"], 3, 8, 90],
      [["latwalk", "sideleg"], 2, 12, 45],
    ],
  ],
  [
    "heavy-60",
    "The full hour",
    "heavy",
    "both",
    "Everything, unhurried, for a day with no ride or run.",
    [
      [SQUAT, 4, 6, 150],
      [HINGE, 4, 6, 120],
      [STEP, 3, 8, 90],
      [PULL, 3, 8, 75],
      [PUSH, 3, 8, 75],
      [["calf"], 3, 10, 45],
      [["plank"], 3, 45, 30],
    ],
  ],
  [
    "barbell",
    "Barbell day",
    "heavy",
    "both",
    "The big lifts for legs and upper body, few reps each. Best with a rack.",
    [
      [["frontsquat", "goblet", "legpress", "splitsquat", "lunge"], 4, 5, 150],
      [["sumo", "dbrdl", "slrdl"], 3, 5, 150],
      [["benchpress", "floorpress", "pushup"], 3, 6, 90],
      [PULL, 3, 8, 75],
      [["plank"], 3, 45, 30],
    ],
  ],
  [
    "hams",
    "Hamstrings and groin",
    "heavy",
    "run",
    "The muscles that work hardest when you run fast. Start with few reps: the first time makes you sore.",
    [
      [["nordic"], 3, 5, 120],
      [HINGE, 3, 6, 120],
      [["copenhagen", "sidelunge"], 2, 20, 45],
      [["legcurl", "ballcurl", "hamwalk"], 3, 8, 60],
      [["calf"], 3, 10, 45],
    ],
  ],
  [
    "keep",
    "Keep it",
    "keep",
    "both",
    "One short session a week holds your strength in race season.",
    [
      [["backsquat", "dbsplit", "splitsquat", "lunge"], 3, 4, 120],
      [["thrust", "bridge"], 2, 6, 90],
      [["plank"], 2, 40, 30],
    ],
  ],
  [
    "keep-run",
    "Keep it, for runners",
    "keep",
    "run",
    "A little of everything that keeps your stride strong.",
    [
      [["dbsplit", "splitsquat", "lunge"], 2, 6, 90],
      [["dbrdl", "slrdl"], 2, 6, 75],
      [["calf"], 3, 8, 45],
      [["sideplank"], 2, 30, 20],
    ],
  ],
  [
    "keep-10",
    "Ten-minute top-up",
    "keep",
    "ride",
    "For weeks when a real session won't fit.",
    [
      [["goblet", "splitsquat", "lunge"], 2, 6, 60],
      [["bridge"], 2, 8, 30],
      [["plank"], 2, 40, 20],
    ],
  ],
  [
    "sprint",
    "Sprint power",
    "power",
    "ride",
    "Heavy, then fast: for sprints, punchy climbs and closing gaps.",
    [
      [["boxjump", "jumpsq"], 4, 5, 90],
      [["backsquat", "dbsplit", "splitsquat", "lunge"], 3, 4, 150],
      [["stepup", "lunge", "slrdl"], 3, 5, 75],
      [["hollow"], 3, 25, 40],
    ],
  ],
  [
    "spring",
    "Springy legs",
    "power",
    "run",
    "Short hops before strength, while you're fresh.",
    [
      [["pogo"], 4, 20, 45],
      [["jumpsq"], 3, 5, 75],
      [["stepup", "lunge"], 3, 6, 75],
      [["calf"], 3, 10, 45],
    ],
  ],
  [
    "swing",
    "Swings and jumps",
    "power",
    "both",
    "Fast hips in half an hour. Stop a set when you slow down.",
    [
      [["boxjump", "jumpsq"], 4, 4, 75],
      [["kbswing", "mbslam", "pogo"], 5, 12, 60],
      [["walklunge"], 3, 10, 60],
      [["mbtwist", "russian"], 3, 16, 40],
    ],
  ],
  [
    "core-10",
    "Core in ten",
    "core",
    "both",
    "Four moves, one after the other.",
    [
      [["deadbug"], 2, 8, 20],
      [["sideplank"], 1, 30, 20],
      [["birddog"], 2, 8, 20],
      [["plank"], 2, 40, 20],
    ],
  ],
  [
    "core",
    "Core for long rides",
    "core",
    "ride",
    "For a back and hips that stay quiet in the last hour.",
    [
      [["deadbug"], 3, 10, 40],
      [["birddog"], 3, 10, 40],
      [["plank"], 3, 45, 40],
      [["superman"], 2, 10, 40],
      [["bridge"], 2, 10, 40],
    ],
  ],
  [
    "steady-hips",
    "Steady hips",
    "core",
    "run",
    "Keeps your pelvis level when you get tired.",
    [
      [["sideplank"], 3, 30, 25],
      [["gmarch"], 3, 10, 40],
      [SIDE, 2, 12, 30],
      [["slrdl"], 2, 8, 45],
      [["mclimb"], 2, 16, 40],
    ],
  ],
  [
    "core-30",
    "Hard core, half an hour",
    "core",
    "both",
    "The tougher versions, for when planks got easy.",
    [
      [["hollow"], 4, 30, 40],
      [["sideplank"], 3, 40, 30],
      [["bear"], 3, 40, 40],
      [["hangleg", "legraise"], 3, 10, 45],
      [["superman"], 3, 12, 40],
      [["mclimb"], 3, 20, 45],
    ],
  ],
  [
    "abs",
    "Classic abs",
    "core",
    "both",
    "The ones everybody knows, no equipment.",
    [
      [["crunch"], 3, 15, 30],
      [["situp"], 3, 10, 40],
      [["russian"], 3, 16, 30],
      [["plank"], 2, 45, 30],
    ],
  ],
  [
    "core-gym",
    "Core at the gym",
    "core",
    "both",
    "Wheel, bar and band, for a trunk that doesn't give when you push hard.",
    [
      [["abwheel", "ballroll", "hollow"], 3, 8, 60],
      [["hangleg", "legraise"], 3, 8, 60],
      [["pallof", "mbchop", "sideplank"], 3, 10, 40],
      [["copenhagen", "gmarch"], 2, 20, 40],
    ],
  ],
  [
    "calves",
    "Calves and hips",
    "feet",
    "run",
    "Loads the parts running loads most.",
    [
      [["calf"], 4, 10, 60],
      [["soleus"], 3, 12, 45],
      [["slrdl"], 3, 8, 60],
      [["march", "gmarch"], 3, 10, 45],
    ],
  ],
  [
    "shins",
    "Shins and ankles",
    "feet",
    "run",
    "Ten minutes, a few times a week, when you build up your running.",
    [
      [["tibraise"], 3, 15, 30],
      [["calf2"], 2, 15, 30],
      [["soleus"], 1, 12, 30],
      [["pogo"], 2, 20, 30],
    ],
  ],
  [
    "bars",
    "Strong on the bars",
    "whole",
    "ride",
    "Shoulders, back and arms for rough roads and long hours in the drops.",
    [
      [PULL, 3, 10, 60],
      [["pushup"], 3, 8, 60],
      [["press", "incpush", "kneepush"], 3, 8, 60],
      [["bandpull", "facepull", "superman"], 2, 12, 45],
      [["bear"], 3, 30, 40],
    ],
  ],
  [
    "whole",
    "Whole body",
    "whole",
    "both",
    "One of each: squat, hinge, push, pull, carry on.",
    [
      [["goblet", "splitsquat", "lunge"], 3, 8, 90],
      [HINGE, 3, 8, 90],
      [["benchpress", "floorpress", "pushup"], 3, 8, 60],
      [PULL, 3, 10, 60],
      [["sidelunge"], 2, 8, 60],
      [["deadbug"], 3, 10, 40],
    ],
  ],
  [
    "hotel",
    "Hotel room",
    "whole",
    "both",
    "No equipment and no noise.",
    [
      [["lunge"], 3, 10, 45],
      [["pushup"], 3, 10, 45],
      [["bridge"], 3, 10, 40],
      [["wallsit"], 3, 40, 40],
      [["sideplank"], 2, 30, 20],
    ],
  ],
  [
    "machines",
    "Gym machines",
    "whole",
    "both",
    "Heavy work without having to balance a bar. Good when you're new to a gym.",
    [
      [["legpress", "goblet", "splitsquat", "lunge"], 3, 10, 90],
      [["legcurl", "dbrdl", "ballcurl", "hamwalk"], 3, 10, 75],
      [["legext", "stepup", "wallsit"], 2, 12, 60],
      [["latpull", "row", "bandpull", "superman"], 3, 10, 75],
      [["cablerow", "facepull", "birddog"], 3, 10, 75],
      [["calf"], 3, 10, 45],
    ],
  ],
  [
    "pull",
    "Pull-ups",
    "whole",
    "both",
    "For your first one or your tenth. Stop each set one short of your most. No bar? Rows, or floor work for the same back.",
    [
      [["pullup", "latpull", "row", "bandpull", "superman"], 4, 5, 120],
      [["chinup", "cablerow", "facepull", "birddog"], 3, 5, 120],
      [["facepull", "bandpull", "birddog"], 2, 12, 45],
      [["farmer", "bear"], 3, 40, 60],
      [["hangleg", "legraise"], 3, 8, 60],
    ],
  ],
  [
    "arms",
    "Arms and shoulders",
    "whole",
    "both",
    "The parts riding and running leave out.",
    [
      [["dips", "pushup"], 3, 8, 75],
      [["curl", "bandpull", "superman"], 3, 10, 45],
      [["latraise", "facepull", "bear"], 3, 12, 45],
      [["triext", "incpush", "kneepush"], 3, 10, 45],
      [["farmer", "sideplank"], 3, 40, 45],
    ],
  ],
  [
    "sweat",
    "No kit, out of breath",
    "whole",
    "both",
    "Strength that gets your heart rate up too. Counts as a hard day.",
    [
      [["burpee"], 4, 8, 60],
      [["walklunge"], 3, 12, 45],
      [["pushup"], 3, 10, 45],
      [["mclimb"], 3, 20, 40],
      [["situp"], 3, 12, 40],
    ],
  ],
  // With a ball (`needs`): the gym ball, the medicine ball, or both.
  [
    "ball-core",
    "Gym ball core",
    "ball",
    "both",
    "Your trunk against something that rolls. Slow and steady beats many reps.",
    [
      [["ballstir"], 3, 30, 40],
      [["ballinch"], 2, 8, 45],
      [["ballcrunch"], 3, 12, 40],
      [["balltuck"], 3, 10, 45],
      [["balldead"], 2, 8, 30],
      [["ballext"], 3, 12, 40],
    ],
    ["gymball"],
  ],
  [
    "ball-legs",
    "Gym ball legs and hips",
    "ball",
    "both",
    "Hamstrings, glutes and quads at home, without weights.",
    [
      [["ballwall"], 3, 12, 60],
      [["ballcurl"], 3, 10, 60],
      [["ballthrust"], 3, 12, 45],
      [["calf"], 3, 10, 45],
      [["ballstir"], 2, 30, 30],
    ],
    ["gymball"],
  ],
  [
    "med-10",
    "Medicine ball in ten",
    "ball",
    "both",
    "Short and quick, one after the other. A light ball is fine.",
    [
      [["mbthrust"], 2, 10, 20],
      [["mbtwist"], 2, 16, 20],
      [["mbslam"], 2, 10, 30],
      [["mbsitup"], 2, 10, 20],
    ],
    ["medball"],
  ],
  [
    "med-power",
    "Medicine ball power",
    "ball",
    "both",
    "Fast throws and turns while you're fresh. Stop a set when you slow down.",
    [
      [["mbslam"], 4, 6, 60],
      [["mbchest"], 3, 8, 60],
      [["mbchop"], 3, 8, 45],
      [["mbthrust"], 3, 8, 60],
      [["mblunge"], 2, 8, 45],
    ],
    ["medball"],
  ],
  [
    "two-balls",
    "Both balls, whole body",
    "ball",
    "both",
    "Legs, trunk and arms with the big ball and the heavy one.",
    [
      [["ballwall"], 3, 12, 45],
      [["ballcurl"], 3, 10, 60],
      [["mbpush"], 3, 8, 60],
      [["mbchop"], 3, 8, 45],
      [["mblunge"], 2, 8, 45],
      [["ballinch"], 2, 8, 45],
      [["ballroll"], 3, 8, 45],
      [["mbtwist"], 2, 16, 30],
    ],
    ["gymball", "medball"],
  ],
];
const MOBILITY: Raw[] = [
  [
    "pre-ride",
    "Before a ride",
    "before",
    "ride",
    "Wakes up hips and back that slept or sat.",
    [
      [["openrot"], 1, 8, 5],
      [["adductor"], 1, 8, 5],
      [["gluteb"], 2, 10, 15],
      [["inchworm"], 1, 5, 10],
      [["wgs"], 1, 5, 5],
      [["airsquat"], 1, 10, 10],
    ],
  ],
  [
    "pre-run",
    "Before a run",
    "before",
    "run",
    "Ankles, hips and a few hops, then you're ready.",
    [
      [["anklerock"], 1, 10, 5],
      [["legswing"], 2, 12, 10],
      [["inchworm"], 1, 5, 10],
      [["wgs"], 1, 5, 5],
      [["calf2"], 1, 15, 10],
      [["pogo"], 2, 20, 20],
    ],
  ],
  [
    "morning",
    "Wake up",
    "before",
    "both",
    "Ten minutes before coffee.",
    [
      [["knee"], 1, 30, 5],
      [["openrot"], 1, 8, 5],
      [["adductor"], 1, 8, 5],
      [["dog"], 1, 30, 10],
      [["inchworm"], 2, 5, 15],
      [["deepsq"], 2, 30, 10],
      [["fold"], 1, 30, 10],
    ],
  ],
  [
    "hips",
    "Hips after the ride",
    "after",
    "ride",
    "For hips and back that sat bent for hours.",
    [
      [["hipflex"], 2, 45, 10],
      [["fig4"], 1, 45, 10],
      [["hamst"], 2, 45, 10],
      [["child"], 1, 60, 10],
    ],
  ],
  [
    "ankles",
    "Calves and ankles",
    "after",
    "run",
    "After a run, or on an easy day.",
    [
      [["calfst"], 2, 45, 10],
      [["soleusst"], 1, 45, 10],
      [["anklerock"], 1, 10, 10],
      [["hamst"], 2, 45, 10],
    ],
  ],
  [
    "back",
    "Back and shoulders",
    "after",
    "both",
    "Undo the riding position, or a day at a desk.",
    [
      [["openrot"], 1, 8, 10],
      [["lats", "ballpray", "child"], 2, 45, 10],
      [["cobra"], 2, 30, 15],
      [["chest"], 2, 30, 10],
      [["seattwist"], 1, 45, 10],
    ],
  ],
  [
    "evening",
    "Evening wind-down",
    "calm",
    "both",
    "Slow and easy before bed.",
    [
      [["child"], 2, 60, 10],
      [["knee"], 1, 45, 10],
      [["lyingtwist"], 1, 60, 10],
      [["butterfly"], 1, 90, 10],
    ],
  ],
  [
    "evening-30",
    "Slow half hour",
    "calm",
    "both",
    "Long holds on the floor. Dim the lights.",
    [
      [["child"], 2, 90, 15],
      [["butterfly"], 2, 90, 15],
      [["pigeon"], 2, 90, 15],
      [["hamst"], 2, 90, 15],
      [["fig4"], 1, 90, 15],
      [["lyingtwist"], 2, 90, 15],
    ],
  ],
  [
    "full-30",
    "Full body, half an hour",
    "long",
    "both",
    "An unhurried half hour for an easy or rest day.",
    [
      [["openrot"], 2, 8, 15],
      [["deepsq"], 3, 45, 20],
      [["hipflex"], 2, 60, 10],
      [["dog"], 3, 45, 20],
      [["hamst"], 2, 60, 15],
      [["calfst"], 2, 45, 10],
      [["pigeon"], 2, 60, 10],
      [["child"], 2, 60, 10],
    ],
  ],
  [
    "ride-30",
    "Rider's reset, half an hour",
    "long",
    "ride",
    "Hips, quads and upper back, the day after a long ride.",
    [
      [["adductor"], 2, 8, 15],
      [["couch", "hipflex"], 3, 60, 15],
      [["pigeon"], 2, 75, 15],
      [["hamstand", "hamst"], 2, 60, 15],
      [["cobra"], 3, 40, 20],
      [["lats", "child"], 2, 60, 15],
      [["chest"], 2, 40, 15],
    ],
  ],
  [
    "run-30",
    "Runner's reset, half an hour",
    "long",
    "run",
    "Calves, ankles and hips, the day after a long run.",
    [
      [["gluteb"], 2, 10, 20],
      [["calfst"], 3, 60, 10],
      [["soleusst"], 2, 45, 10],
      [["quad"], 2, 60, 10],
      [["deepsq"], 3, 45, 20],
      [["hipflex"], 2, 60, 10],
      [["fig4"], 1, 60, 10],
      [["child"], 2, 60, 10],
    ],
  ],
  [
    "full-60",
    "Long mobility hour",
    "long",
    "both",
    "Easy moving first, then long, slow holds. Best on a rest day.",
    [
      [["openrot"], 2, 10, 15],
      [["birddog"], 2, 10, 20],
      [["gluteb"], 2, 12, 20],
      [["deepsq"], 4, 60, 20],
      [["dog"], 4, 60, 20],
      [["hipflex"], 3, 90, 15],
      [["pigeon"], 2, 90, 15],
      [["hamst"], 4, 90, 15],
      [["calfst"], 2, 60, 10],
      [["lyingtwist"], 2, 90, 10],
      [["child"], 3, 120, 15],
    ],
  ],
  [
    "hips-60",
    "Hips and legs hour",
    "long",
    "both",
    "An hour below the waist, for the week after a race or a big block.",
    [
      [["adductor"], 2, 10, 15],
      [["legswing"], 2, 12, 15],
      [["deepsq"], 4, 60, 20],
      [["couch", "hipflex"], 3, 90, 15],
      [["pigeon"], 3, 90, 15],
      [["butterfly"], 3, 120, 15],
      [["hamstand", "hamst"], 3, 90, 15],
      [["calfst"], 2, 60, 10],
      [["soleusst"], 2, 60, 10],
      [["fig4"], 2, 60, 10],
      [["knee"], 2, 60, 10],
    ],
  ],
  [
    "ball-back",
    "Open up on the gym ball",
    "after",
    "both",
    "For a back and chest that were bent over the bars, or a desk.",
    [
      [["ballpray"], 2, 45, 10],
      [["openrot"], 1, 8, 10],
      [["ballback"], 2, 45, 15],
      [["hipflex"], 1, 45, 10],
    ],
    ["gymball"],
  ],
  // Foam rolling. The stretches in them need nothing, the rest needs the roller (`needs` below).
  [
    "roll-pre",
    "Roll, then go",
    "roll",
    "both",
    "Short and light, then a few moves to wake up. Before a ride or a run.",
    [
      [["rollcalf"], 1, 40, 5],
      [["rollquad"], 1, 40, 5],
      [["rollglute"], 1, 30, 5],
      [["rollext"], 1, 8, 5],
      [["gluteb"], 1, 12, 10],
      [["legswing"], 1, 12, 5],
    ],
  ],
  [
    "roll-legs",
    "Legs in ten",
    "roll",
    "both",
    "The four big ones. The one to do when you only do one.",
    [
      [["rollcalf"], 2, 45, 10],
      [["rollham"], 2, 45, 10],
      [["rollquad"], 2, 45, 10],
      [["rollglute"], 1, 60, 10],
    ],
  ],
  [
    "roll-ride",
    "Roll after a ride",
    "roll",
    "ride",
    "Quads, hips and a back that was bent for hours.",
    [
      [["rollquad"], 2, 45, 10],
      [["rollhip"], 1, 45, 10],
      [["rollit"], 1, 45, 10],
      [["rollglute"], 1, 60, 10],
      [["rollback"], 2, 45, 10],
      [["rollext"], 1, 8, 10],
    ],
  ],
  [
    "roll-run",
    "Roll after a run",
    "roll",
    "run",
    "Everything below the waist that took the landing.",
    [
      [["rollcalf"], 2, 60, 10],
      [["rollshin"], 1, 45, 10],
      [["rollham"], 2, 45, 10],
      [["rollquad"], 2, 45, 10],
      [["rolladd"], 1, 45, 10],
      [["rollglute"], 1, 60, 10],
    ],
  ],
  [
    "roll-back",
    "Upper back and shoulders",
    "roll",
    "both",
    "After long hours on the bars or at a desk.",
    [
      [["rollback"], 2, 60, 10],
      [["rolllats"], 1, 60, 10],
      [["rollext"], 2, 8, 15],
      [["rollopen"], 2, 60, 15],
    ],
  ],
  [
    "roll-30",
    "Full body roll, half an hour",
    "roll",
    "both",
    "Head to toe, unhurried. For an easy or rest day.",
    [
      [["rollcalf"], 2, 60, 10],
      [["rollshin"], 1, 45, 10],
      [["rollham"], 2, 60, 10],
      [["rollglute"], 1, 90, 10],
      [["rollquad"], 2, 60, 10],
      [["rollhip"], 1, 60, 10],
      [["rolladd"], 1, 60, 10],
      [["rollit"], 1, 60, 10],
      [["rollback"], 2, 60, 10],
      [["rolllats"], 1, 60, 10],
      [["rollext"], 2, 8, 10],
      [["rollopen"], 1, 120, 10],
    ],
  ],
  [
    "roll-stretch",
    "Roll and stretch, half an hour",
    "roll",
    "both",
    "Roll a muscle, then stretch it while it's loose.",
    [
      [["rollcalf"], 2, 45, 10],
      [["calfst"], 1, 60, 10],
      [["rollham"], 2, 45, 10],
      [["hamst"], 2, 60, 10],
      [["rollquad"], 2, 45, 10],
      [["couch", "hipflex"], 1, 75, 10],
      [["rollglute"], 1, 60, 10],
      [["pigeon"], 1, 75, 10],
      [["rollback"], 2, 45, 10],
      [["rollext"], 1, 8, 10],
      [["child"], 1, 90, 10],
      [["rollopen"], 1, 90, 10],
    ],
  ],
  [
    "roll-60",
    "Roll and stretch hour",
    "roll",
    "both",
    "The whole hour, for the day after a race or a very long one. Take your time.",
    [
      [["rollcalf"], 2, 60, 15],
      [["rollshin"], 1, 60, 10],
      [["calfst"], 2, 60, 10],
      [["rollham"], 2, 60, 15],
      [["hamst"], 3, 75, 15],
      [["rollquad"], 2, 60, 15],
      [["rollhip"], 1, 60, 10],
      [["couch", "hipflex"], 2, 75, 10],
      [["rolladd"], 1, 60, 10],
      [["butterfly"], 2, 90, 15],
      [["rollit"], 1, 60, 10],
      [["rollglute"], 1, 90, 10],
      [["pigeon"], 2, 90, 10],
      [["rollback"], 2, 60, 15],
      [["rolllats"], 1, 60, 10],
      [["rollext"], 2, 8, 15],
      [["lyingtwist"], 1, 90, 10],
      [["rollopen"], 2, 120, 15],
    ],
  ],
];
const make =
  (kind: GymKind) =>
  ([id, n, cat, sport, about, x, needs = cat === "roll" ? ["roller"] : undefined]: Raw): GymSession => ({
    id: (kind === "mobility" ? "m-" : "s-") + id,
    kind,
    n,
    cat,
    sport,
    about,
    x,
    ...(needs ? { needs } : {}),
  });
export const GYM: GymSession[] = [...STRENGTH.map(make("strength")), ...MOBILITY.map(make("mobility"))];
const BY_ID = new Map(GYM.map((s) => [s.id, s]));
export const gymById = (id: string) => BY_ID.get(id) || null;

/** An exercise the rider typed in: no picture and no instructions, only its name. */
const typedIn = (o: OwnItem, kind: GymKind): Exercise => ({
  id: "",
  n: o.n || "Exercise",
  area: "core",
  mob: kind === "mobility",
  kit: [],
  cue: [],
  why: "",
  aka: [],
  side: !!o.side,
  hold: !!o.hold,
  rep: 3,
});
/** The session with the rider's equipment: the best option of each slot that isn't in the session already. `picked`: the exercises it was put on a day with. */
export function gymItems(s: GymSession, kit: Kit[], picked?: string[]): GymItem[] {
  if (s.own)
    return s.own.map((o) => ({
      x: (o.id && exerciseById(o.id)) || typedIn(o, s.kind),
      sets: o.sets,
      reps: o.reps,
      rest: o.rest,
      instead: null,
      note: o.note,
    }));
  const used = new Set<string>(),
    has = s.needs ? [...kit, ...s.needs] : kit;
  return s.x.flatMap(([ids, sets, reps, rest]) => {
    const all = ids.map((id) => exerciseById(id)!),
      x = all.find((e) => (picked ? picked.includes(e.id) : hasKit(e, has)) && !used.has(e.id));
    if (!x) return [];
    const twice = used.has(all[0].id);
    used.add(x.id);
    // Held for time in place of counted reps (or the other way round) keeps about the same work.
    const n = x.hold === all[0].hold ? reps : x.hold ? 45 : 8;
    return [{ x, sets, reps: n, rest, instead: x === all[0] || twice ? null : all[0] }];
  });
}
/** What a session needs that the rider hasn't ticked: "foam roller". */
export const lacks = (s: GymSession, kit: Kit[] | null) =>
  (s.needs || [])
    .filter((k) => !kit?.includes(k))
    .map((k) => KIT[k].toLowerCase())
    .join(" and ");
/** How to do a session of stretches, rolling or both. */
export const mobilityHow = (items: GymItem[]) => {
  const roll = items.some((i) => i.x.kit.includes("roller")),
    more = items.some((i) => i.x.mob && !i.x.kit.includes("roller"));
  return [
    roll
      ? "Roll slowly, about three seconds each way, and keep breathing. Firm is fine, sharp pain isn't: put more weight on your hands or feet. Stay off your lower back, joints and bones, and leave out anything injured or swollen."
      : "",
    roll && more
      ? "Stretch to a gentle pull, never pain."
      : roll
        ? ""
        : "Go to a gentle pull, never pain, and keep breathing.",
  ]
    .filter(Boolean)
    .join(" ");
};
const CHANGE = 15; // seconds to get to the next exercise
/** Minutes of easy riding, jogging or walking first: before anything with weight, not before short or floor work. */
export const warmUpOf = (s: GymSession) =>
  s.own
    ? s.kind === "strength" && s.own.some((o) => o.id && exerciseById(o.id)?.kit.length)
      ? 5
      : 0
    : s.kind === "mobility" || ["core", "feet"].includes(s.cat) || s.id === "s-ball-core" || /10|ten/.test(s.id)
      ? 0
      : 5;
export const gymMinutes = (s: GymSession, items: GymItem[]) => {
  const secs = items.reduce(
    (t, { x, sets, reps, rest }) =>
      t + sets * ((x.hold ? reps : reps * (x.rep > 1 && x.rep < 2 ? 3 : x.rep)) * (x.side ? 2 : 1) + rest) + CHANGE,
    0,
  );
  return Math.round(secs / 60) + warmUpOf(s);
};
/** "3 × 8 each side". */
export const doseText = ({ x, sets, reps }: GymItem) =>
  `${sets} × ${x.hold ? secsText(reps) : reps}${x.side ? " each side" : ""}`;
/** "Strength", "Mobility" or "Physio". */
export const kindText = (s: GymSession) => (s.physio ? "Physio" : s.kind === "strength" ? "Strength" : "Mobility");
export const SPORT_TEXT = { ride: "For cycling", run: "For running", both: "For everyone" };

// ---------- the rider's equipment ----------
const KIT_KEY = "watts:kit";
export const cleanKit = (v: any): Kit[] => KITS.filter((k) => Array.isArray(v) && v.includes(k));
/** What the rider has, or null when they never said. */
export async function loadKit(env: Env): Promise<Kit[] | null> {
  const v = await env.USERS.get<any>(KIT_KEY, "json").catch(() => null);
  return Array.isArray(v) ? cleanKit(v) : null;
}
export async function saveKit(env: Env, picked: string[]) {
  const kit = cleanKit(picked),
    old = await loadKit(env);
  if (!old || old.join() !== kit.join()) await env.USERS.put(KIT_KEY, JSON.stringify(kit));
  return kit;
}

// ---------- the 3D athlete ----------
export type Body = "man" | "woman";
const BODY_KEY = "watts:figure";
export const loadBody = async (env: Env): Promise<Body | null> => {
  const v = await env.USERS.get(BODY_KEY).catch(() => null);
  return v === "man" || v === "woman" ? v : null;
};
export async function saveBody(env: Env, body: string) {
  if ((body === "man" || body === "woman") && (await loadBody(env)) !== body) await env.USERS.put(BODY_KEY, body);
}
export type Look = "athlete" | "muscles" | "glow";
export const LOOKS: [Look, string][] = [
  ["athlete", "Athlete"],
  ["muscles", "Muscles"],
  ["glow", "Glow"],
];
const LOOK_KEY = "watts:look";
const isLook = (v: any): v is Look => LOOKS.some(([id]) => id === v);
export const loadLook = async (env: Env): Promise<Look | null> => {
  const v = await env.USERS.get(LOOK_KEY).catch(() => null);
  return isLook(v) ? v : null;
};
/** `first`: a look kept in a browser from before it was a setting. It never replaces a chosen one. */
export async function saveLook(env: Env, look: string, first = false) {
  if (!isLook(look)) return;
  const old = await loadLook(env);
  if (old !== look && !(first && old)) await env.USERS.put(LOOK_KEY, look);
}

// ---------- the rider's own sessions ----------
const OWN_KEY = "watts:gym";
export const OWN_MAX = 40,
  OWN_ITEMS = 20;
const int = (v: any, lo: number, hi: number, d: number) =>
  Number.isFinite(+v) && v !== "" && v != null ? Math.max(lo, Math.min(hi, Math.round(+v))) : d;
const line = (v: any, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n).trim() : "");
/** A session as the builder sent it, with everything out of range put right. Null items or no name: not one yet. */
export function cleanOwn(v: any): { s: GymSession; error?: string } {
  const kind: GymKind = v?.kind === "strength" ? "strength" : "mobility",
    physio = v?.kind === "physio" || (kind === "mobility" && v?.physio === true);
  const own = (Array.isArray(v?.own) ? v.own : []).slice(0, OWN_ITEMS).flatMap((o: any): OwnItem[] => {
    const x = typeof o?.id === "string" ? exerciseById(o.id) : null,
      n = x ? "" : line(o?.n, 60),
      hold = x ? x.hold : !!o?.hold;
    if (!x && !n) return [];
    const note = line(o.note, 140);
    return [
      {
        ...(x ? { id: x.id } : { n, ...(o.side ? { side: true } : {}), ...(hold ? { hold } : {}) }),
        sets: int(o.sets, 1, 10, 3),
        reps: hold ? int(o.reps, 5, 600, 30) : int(o.reps, 1, 100, 10),
        rest: int(o.rest, 0, 600, 60),
        ...(note ? { note } : {}),
      },
    ];
  });
  const s: GymSession = {
    id: /^my-[a-z0-9]{4,12}$/.test(v?.id) ? v.id : "",
    kind,
    n: line(v?.n, 60),
    cat: "own",
    sport: "both",
    about: line(v?.about, 200),
    x: [],
    own,
    ...(physio ? { physio } : {}),
  };
  return { s, error: !s.n ? "Give your session a name." : !own.length ? "Add at least one exercise." : undefined };
}
export async function loadOwn(env: Env): Promise<GymSession[]> {
  const v = await env.USERS.get<any>(OWN_KEY, "json").catch(() => null);
  return (Array.isArray(v) ? v : [])
    .map((x) => cleanOwn(x))
    .filter((x) => x.s.id && !x.error)
    .map((x) => x.s);
}
/** Saves a new session (no id yet) or changes the one with its id, which keeps its kind. */
export async function saveOwn(env: Env, s: GymSession): Promise<{ s: GymSession; error?: string }> {
  const list = await env.USERS.get<any>(OWN_KEY, "json").then((v) => (Array.isArray(v) ? (v as GymSession[]) : [])),
    i = list.findIndex((o) => o.id === s.id);
  if (i >= 0) {
    const { physio: _, ...rest } = s,
      now = { ...rest, kind: list[i].kind, ...(list[i].physio ? { physio: true } : {}) };
    if (JSON.stringify(list[i]) === JSON.stringify(now)) return { s: now };
    list[i] = now;
    await env.USERS.put(OWN_KEY, JSON.stringify(list));
    return { s: now };
  }
  if (list.length >= OWN_MAX)
    return { s, error: `You have ${OWN_MAX} sessions of your own, which is the most. Delete one first.` };
  const made = { ...s, id: "my-" + crypto.randomUUID().slice(0, 8) };
  await env.USERS.put(OWN_KEY, JSON.stringify([made, ...list]));
  return { s: made };
}
export async function deleteOwn(env: Env, id: string) {
  const list = await env.USERS.get<any>(OWN_KEY, "json"),
    kept = Array.isArray(list) ? list.filter((s) => s.id !== id) : [];
  if (Array.isArray(list) && kept.length < list.length) await env.USERS.put(OWN_KEY, JSON.stringify(kept));
}

/** What the builder starts from: an own session as it is, or a library one with the rider's equipment, as a new one. */
export const copyOf = (s: GymSession, kit: Kit[] | null): GymSession =>
  s.own
    ? s
    : {
        ...s,
        id: "",
        cat: "own",
        sport: "both",
        x: [],
        own: gymItems(s, kit || []).map((i) => ({ id: i.x.id, sets: i.sets, reps: i.reps, rest: i.rest })),
      };

// ---------- a session on a day ----------
/** plan.gym[date]: at most one strength, one mobility and one physio session. ev: its Intervals.icu event. */
export interface GymEntry {
  id: string;
  min: number;
  /** Its exercises when it was put there (the rider's equipment then). */
  x: string[];
  ev?: number;
  /** An own session as it was put there: it stays on the day when the rider deletes it from their list. */
  own?: GymSession;
  /** Put there by the plan (gymplan.ts), not by the rider: it may change with the plan. */
  auto?: true;
  /** Followed to the end (or part of it) in the app: minutes, sets done of all, effort 1-10. */
  done?: {
    min: number;
    sets: number;
    of: number;
    rpe?: number;
    /** What was lifted, and when (ms), to find the watch's recording of it (gymlog.ts). */
    log?: LogItem[];
    from?: number;
    at?: number;
    /** The Intervals.icu activity its sets are on. kept: that one had another app's sets already. was: it had this session's, before it was done again. */
    sent?: string;
    kept?: true;
    was?: string;
    tries?: number;
  };
}
export const sessionOf = (e: GymEntry) => e.own || gymById(e.id);
export const slotOf = (s: GymSession) => (s.physio ? "physio" : s.kind);
export const entryOf = (s: GymSession, items: GymItem[]): GymEntry => ({
  id: s.id,
  min: gymMinutes(s, items),
  x: items.map((i) => i.x.id).filter(Boolean),
  ...(s.own ? { own: s } : {}),
});
export const gymOn = (plan: Plan | null | undefined, date: Day): { s: GymSession; e: GymEntry }[] =>
  ((plan?.gym?.[date] || []) as GymEntry[]).flatMap((e) => (sessionOf(e) ? [{ s: sessionOf(e)!, e }] : []));

/** The calendar workout: the exercises as plain lines (Garmin and Wahoo get no strength steps from Intervals.icu). */
export function gymEvent(s: GymSession, items: GymItem[], date: Day) {
  const lines = items.map(
    (i) => `${i.x.n}: ${doseText(i)}${i.rest >= 30 ? `, rest ${secsText(i.rest)}` : ""}${i.note ? ` (${i.note})` : ""}`,
  );
  return {
    category: "WORKOUT",
    start_date_local: `${date}T00:00:00`,
    type: s.kind === "strength" ? "WeightTraining" : "Workout",
    name: s.n,
    description: [s.about, lines.join("\n")].filter(Boolean).join("\n\n"),
    external_id: `watts-${s.kind === "strength" ? "gym" : slotOf(s)}-${date}`,
  };
}
/** Puts it on the calendar (again) and returns the event's id. */
export async function sendGym(cred: any, s: GymSession, items: GymItem[], date: Day): Promise<number | undefined> {
  const out = await intervals(cred, "/athlete/0/events/bulk?upsert=true", {
    method: "POST",
    body: JSON.stringify([gymEvent(s, items, date)]),
  });
  return (Array.isArray(out) ? out : [])[0]?.id;
}

/** Sends the sessions ahead that aren't on the calendar yet (just added, or Intervals.icu was down then). The plan's own ones go up to `end`, like the rides. */
export async function sendNewGym(cred: any, plan: Plan, today: Day, end: Day, signal?: AbortSignal) {
  const fresh = gymAhead(plan, today).filter((x) => x.e.ev == null && !x.e.done && !(x.e.auto && x.date > end));
  if (!fresh.length) return 0;
  const events = fresh.map(({ s, e, date }) => gymEvent(s, gymItems(s, [], e.x), date));
  const out = await intervals(cred, "/athlete/0/events/bulk?upsert=true", {
      signal,
      method: "POST",
      body: JSON.stringify(events),
    }),
    list = Array.isArray(out) ? out : [];
  fresh.forEach((x, i) => (x.e.ev = (list.find((v) => v?.external_id === events[i].external_id) || list[i])?.id));
  return fresh.length;
}

export const drop = (plan: Plan, date: Day, gone: (s: GymSession) => boolean) => {
  const kept: GymEntry[] = [];
  for (const e of (plan.gym?.[date] || []) as GymEntry[]) {
    const s = sessionOf(e);
    if (s && !gone(s)) kept.push(e);
    else if (e.ev != null) (plan.pendingDeletes = plan.pendingDeletes || []).push(e.ev);
  }
  if (kept.length) plan.gym![date] = kept;
  else if (plan.gym) delete plan.gym[date];
  if (plan.gym && !Object.keys(plan.gym).length) delete plan.gym;
};
/** Puts a session on a day of the plan, in place of the day's other session of its kind. */
export function putGym(
  plan: Plan,
  s: GymSession,
  items: GymItem[],
  date: Day,
  today: Day,
): { error?: string; text?: string; changes?: any[] } {
  if (date < today || !weekOf(plan, date)) return { error: "That day can't be changed." };
  let extra = "",
    changes: any[] = [];
  if (s.kind === "strength" && !isStrengthDay(plan, date)) {
    // A ride already done that day stays: the session is simply added to it.
    const r: any = makeStrength(plan, date, today);
    if (!r.error) {
      extra = r.text.match(/ \(took (.+) off the plan\)/)?.[1] || "";
      changes = r.changes || [];
    }
  }
  drop(plan, date, (o) => slotOf(o) === slotOf(s));
  plan.gym = { ...(plan.gym || {}), [date]: [...(plan.gym?.[date] || []), entryOf(s, items)] };
  return { text: `Added ${s.n} on ${date}${extra ? ` (took ${extra} off the plan)` : ""}.`, changes };
}
export function takeGymOff(
  plan: Plan,
  date: Day,
  id: string,
  today: Day,
): { error?: string; text?: string; changes?: any[] } {
  const s = gymOn(plan, date).find((x) => x.s.id === id)?.s;
  if (!s || date < today) return { error: "Nothing to take off there." };
  // One the plan put there: not again on this day.
  if (plan.gym![date].some((e) => e.id === id && e.auto))
    plan.gymSkip = { ...(plan.gymSkip || {}), [date]: [...(plan.gymSkip?.[date] || []), slotOf(s)] };
  drop(plan, date, (o) => o.id === id);
  return { text: `Took ${s.n} off ${date}.`, changes: [] };
}
/** Followed in the app. A session that wasn't on the day is added to it as done; the day's ride stays. */
export function finishGym(
  plan: Plan,
  s: GymSession,
  items: GymItem[],
  date: Day,
  d: { min: any; sets: any; of: any; rpe: any; log?: LogItem[]; from?: number; at?: number },
) {
  const of = int(d.of, 1, 400, 1),
    rpe = int(d.rpe, 0, 10, 0),
    done = {
      min: int(d.min, 1, 360, 1),
      sets: int(d.sets, 1, of, 1),
      of,
      ...(rpe ? { rpe } : {}),
      ...(d.log?.length ? { log: d.log, from: d.from, at: d.at } : {}),
    };
  const e: GymEntry | undefined = (plan.gym?.[date] || []).find((x: GymEntry) => x.id === s.id),
    was = e?.done?.kept ? undefined : e?.done?.sent || e?.done?.was;
  if (e) e.done = { ...done, ...(was ? { was } : {}) };
  else plan.gym = { ...(plan.gym || {}), [date]: [...(plan.gym?.[date] || []), { ...entryOf(s, items), done }] };
}
/** The day's strength session, when it was followed in the app. */
export const gymDone = (plan: Plan | null | undefined, date: Day) =>
  gymOn(plan, date).find((x) => x.s.kind === "strength" && x.e.done)?.e.done || null;
/** An own session was changed: the days ahead that have it follow, and go to the calendar again. True when any did. */
export function refreshOwn(plan: Plan, s: GymSession, today: Day) {
  const ahead = gymAhead(plan, today).filter(
    (x) => x.e.id === s.id && !x.e.done && JSON.stringify(x.e.own) !== JSON.stringify(s),
  );
  for (const { e } of ahead) {
    Object.assign(e, entryOf(s, gymItems(s, [])));
    delete e.ev; // the same address on the calendar: the workout there is replaced
  }
  return ahead.length > 0;
}
/** The day stopped being a strength day: its strength session goes too. */
export const dropStrength = (plan: Plan, date: Day) => drop(plan, date, (s) => s.kind === "strength");
/** Sessions still to come (on the calendar, if they have an event). */
export const gymAhead = (plan: Plan | null, today: Day) =>
  Object.keys(plan?.gym || {})
    .filter((d) => d >= today)
    .flatMap((d) => gymOn(plan, d).map((x) => ({ ...x, date: d })));
/** A new plan keeps the sessions already put on days ahead. */
export function carryGym(plan: Plan, old: Plan | null, today: Day) {
  const ahead = gymAhead(old, today);
  for (const { s, e, date } of ahead) {
    // What the old plan put there itself goes: the new one puts its own (fillGym).
    if (!weekOf(plan, date) || (e.auto && !e.done)) {
      if (e.ev != null) (plan.pendingDeletes = plan.pendingDeletes || []).push(e.ev);
      continue;
    }
    if (s.kind === "strength" && !isStrengthDay(plan, date)) makeStrength(plan, date, today);
    plan.gym = { ...(plan.gym || {}), [date]: [...(plan.gym?.[date] || []), e] };
  }
}
/** For the AI coach: whose strength day it is, and any mobility session. */
export const strengthWhose = (plan: Plan, date: Day) => {
  const s = gymOn(plan, date).find((x) => x.s.kind === "strength");
  return s
    ? `with "${s.s.n}" (${s.e.min} min) ${s.s.own ? "that they built themselves" : s.e.auto ? "planned by Watts Next" : "from the strength library"}${s.e.done ? `, already done: ${s.e.done.sets} of ${s.e.done.of} sets in ${s.e.done.min} min${s.e.done.rpe ? `, effort ${s.e.done.rpe}/10` : ""}${s.e.done.log?.length ? ` (${s.e.done.log.map((l) => `${logName(l)} ${logText(l)}`).join("; ")})` : ""}` : ""}`
    : "with the rider's own coach";
};
export const mobilityLine = (plan: Plan, date: Day) => {
  const on = gymOn(plan, date),
    m = on.find((x) => x.s.kind === "mobility" && !x.s.physio),
    p = on.find((x) => x.s.physio);
  return (
    (p
      ? ` It also has the rider's physio session (${p.e.min} min), set by their physio: never change it or suggest exercises for an injury.`
      : "") + (m ? ` It also has an optional mobility session, "${m.s.n}" (${m.e.min} min, no training load).` : "")
  );
};
