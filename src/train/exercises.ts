// The exercise library: names, equipment, how to do each one and what it's good for. How they move and the muscles
// they work are in figure/poses.ts (same ids).

import { MOVES, type Muscle } from "./figure/poses.js";

export type Kit = "dumbbells" | "barbell" | "bench" | "band" | "pullbar" | "kettlebell" | "dipbars" | "wheel" | "machines";
export const KIT: Record<Kit, string> = { dumbbells: "Dumbbells", barbell: "Barbell", bench: "Bench or box", band: "Band", pullbar: "Pull-up bar", kettlebell: "Kettlebell", dipbars: "Dip bars", wheel: "Ab wheel", machines: "Gym machines" };
export const KITS = Object.keys(KIT) as Kit[];

export type Area = "legs" | "glutes" | "calves" | "core" | "upper" | "hips" | "thighs" | "ankles" | "back";
export const AREAS: Record<"strength" | "mobility", [Area, string][]> = {
  strength: [["legs", "Legs"], ["glutes", "Glutes and hips"], ["calves", "Calves and feet"], ["core", "Core"], ["upper", "Upper body"]],
  mobility: [["hips", "Hips"], ["thighs", "Thighs"], ["ankles", "Calves and ankles"], ["back", "Back and shoulders"]],
};
export const MUSCLE: Record<Muscle, string> = {
  quads: "Quads", hams: "Hamstrings", glutes: "Glutes", adductors: "Inner thighs", flexors: "Hip flexors", calves: "Calves", shins: "Shins", biceps: "Biceps", triceps: "Triceps",
  forearms: "Forearms", shoulders: "Shoulders", lats: "Upper back", traps: "Between the shoulders", lowerback: "Lower back", chest: "Chest", obliques: "Side abs", abs: "Abs",
};

export interface Exercise {
  id: string;
  n: string;
  area: Area;
  /** A stretch or mobility move: no load, never a strength day. */
  mob: boolean;
  /** Everything it needs. */
  kit: Kit[];
  cue: string[];
  why: string;
  /** Other names (gym shorthand, Lithuanian), for search and for matching a coach's text. */
  aka: string[];
  /** Per side, held for time, and the seconds one rep takes: from the move itself. */
  side: boolean;
  hold: boolean;
  rep: number;
}
type Row = [id: string, name: string, area: Area, kit: Kit[], cue: string[], why: string, aka: string[]];

const STRENGTH: Row[] = [
  // legs
  ["backsquat", "Back squat", "legs", ["barbell"], ["Feet about shoulder width, toes slightly out", "Sit down between your hips, chest up", "Push the floor away, knees over toes"], "More force per pedal stroke, so the same watts cost less.", ["squat", "bs", "barbell squat", "pritūpimai su štanga", "pritūpimai"]],
  ["goblet", "Goblet squat", "legs", ["dumbbells"], ["Hold the weight close to your chest", "Elbows go down between your knees", "Stand up tall at the top"], "The easiest squat to do well without a rack.", ["db squat", "kb goblet", "kettlebell squat", "pritūpimai su svarmeniu", "pritūpimai su svoriu"]],
  ["airsquat", "Bodyweight squat", "legs", [], ["Arms forward for balance", "Sit back and down, heels stay down", "Three seconds down makes it harder"], "Learn the squat first, then add weight.", ["air squat", "bw squat", "squats", "pritūpimai be svorio"]],
  ["splitsquat", "Bulgarian split squat", "legs", ["bench"], ["Back foot on the bench, laces down", "Drop straight down, most weight on the front heel", "Keep the front knee in line with your toes"], "Works each leg alone, like pedalling and running do.", ["bss", "bulgarian", "rear foot elevated split squat", "rfess", "bulgariški pritūpimai", "bulgarai"]],
  ["dbsplit", "Dumbbell split squat", "legs", ["dumbbells"], ["A long step, feet stay where they are", "Lower until the back knee nearly touches", "Drive up through the front heel"], "Heavy single-leg work with nothing but two dumbbells.", ["split squat", "db split squat", "static lunge", "pritūpimai žirklėmis"]],
  ["lunge", "Reverse lunge", "legs", [], ["Step back softly onto the ball of your foot", "Lower until the back knee nearly touches", "Push through the front heel to stand"], "Kind to the knees and needs no equipment.", ["lunges", "back lunge", "rl", "įtūpstai", "įtūpstai atgal", "išpuoliai"]],
  ["sidelunge", "Side lunge", "legs", [], ["Big step to the side, toes forward", "Sit back over that leg, the other stays straight", "Push off the floor to come back"], "Strength out to the side, which riding and running never train.", ["lateral lunge", "cossack", "šoniniai įtūpstai", "įtūpstai į šoną"]],
  ["stepup", "Step-up", "legs", ["bench"], ["Whole foot on the box", "Lean slightly forward, don't push off the back leg", "Lower slowly"], "Close to the hip and knee angles of a pedal stroke.", ["step ups", "box step up", "su", "užlipimai", "lipimas ant dėžės"]],
  ["stepdown", "Step-down", "legs", ["bench"], ["Stand on the box on one leg", "Bend slowly until the other heel taps the floor", "Knee stays over your toes, hips level"], "Teaches the knee to take braking forces, handy for downhills.", ["step downs", "heel tap", "eccentric step down", "nulipimai"]],
  ["boxsquat1", "Single-leg sit to bench", "legs", ["bench"], ["Stand on one leg in front of the bench", "Sit back slowly, arms forward", "Stand up without rocking"], "Shows and fixes the weaker leg.", ["pistol to box", "single leg squat", "sl box squat", "pritūpimai ant vienos kojos", "pistoletas"]],
  ["wallsit", "Wall sit", "legs", [], ["Back flat on the wall, thighs level", "Knees over your ankles", "Keep breathing"], "Long quad tension with no joint movement, easy on sore knees.", ["wall squat", "kėdutė", "sėdėjimas prie sienos"]],
  ["jumpsq", "Squat jump", "legs", [], ["Quick dip, then jump as high as you can", "Land softly and quietly", "Few reps, full rest, while you're fresh"], "Trains you to use your strength fast, for sprints and hills.", ["jump squat", "squat jumps", "šuoliai iš pritūpimo", "šuoliukai pritūpus"]],
  ["frontsquat", "Front squat", "legs", ["barbell"], ["Bar on the front of your shoulders, elbows high", "Sit straight down, chest up", "If the elbows drop, the weight is too heavy"], "More quads and a straighter back than the back squat.", ["fs", "barbell front squat", "pritūpimai su štanga priekyje", "pritūpimai štanga ant krūtinės", "priekiniai pritūpimai"]],
  ["walklunge", "Walking lunge", "legs", [], ["A long step forward, back knee nearly to the floor", "Push through the front heel into the next step", "Trunk tall, hips level"], "Legs and balance together, one step at a time.", ["walking lunges", "forward lunge", "lunge walk", "įtūpstai einant", "įtūpstai pirmyn", "einantys įtūpstai"]],
  ["boxjump", "Box jump", "legs", ["bench"], ["Swing your arms and jump up tall", "Land softly with both feet flat", "Step down, don't jump down"], "Fast legs with a soft landing.", ["box jumps", "šuoliai ant dėžės", "užšokimai ant dėžės", "šuoliukai ant dėžės"]],
  ["legpress", "Leg press", "legs", ["machines"], ["Lower back stays on the pad", "Lower until your knees are well bent", "Don't snap the knees straight"], "Heavy legs without having to balance the weight.", ["leg press machine", "45 degree leg press", "kojų spaudimas", "kojų presas", "spaudimas kojomis"]],
  ["legext", "Leg extension", "legs", ["machines"], ["Knees in line with the machine's joint", "Straighten your legs, hold for a second", "Lower slowly"], "The quads alone, at any weight.", ["leg extensions", "knee extension", "quad extension", "kojų tiesimas", "kojų tiesimas treniruoklyje"]],
  // hamstrings, glutes and hips
  ["sumo", "Sumo deadlift", "glutes", ["barbell"], ["Wide feet, toes out, hands inside your knees", "Knees push out over your toes", "Chest up, push the floor away"], "A deadlift with more hips and less lower back.", ["sumo dl", "sumo deadlifts", "sumo trauka", "sumo mirties trauka"]],
  ["kbswing", "Kettlebell swing", "glutes", ["kettlebell"], ["Hinge back, the bell between your legs", "Snap your hips straight, arms only guide it", "Let it float to chest height"], "Fast hips, and it gets you breathing too.", ["kb swing", "kb swings", "swings", "russian swing", "svarsčio mostai", "svarsčio mostas", "giros mostai"]],
  ["legcurl", "Leg curl", "glutes", ["machines"], ["Hips stay down on the pad", "Pull your heels to your backside", "Three seconds back down"], "Hamstrings on their own, the ones a squat leaves out.", ["lying leg curl", "seated leg curl", "hamstring curl machine", "machine hamstring curl", "kojų lenkimas", "kojų lenkimas gulint", "kojų lenkimas treniruoklyje"]],
  ["nordic", "Nordic curl", "glutes", [], ["Kneel on something soft, ankles held down", "Fall forward as slowly as you can, hips straight", "Catch yourself with your hands"], "One of the best studied ways to cut hamstring injuries.", ["nordic hamstring curl", "nordic hamstring", "nordics", "nordic curls", "russian hamstring curl", "šiaurietiški lenkimai", "nordic lenkimai"]],
  ["deadlift", "Deadlift", "glutes", ["barbell"], ["Bar over the middle of your feet", "Flat back, pull the slack out of the bar", "Push the floor away and stand tall"], "The whole back of the body in one lift.", ["dl", "conventional deadlift", "mirties trauka", "trauka nuo žemės"]],
  ["rdl", "Romanian deadlift", "glutes", ["barbell"], ["Push your hips back, soft knees", "Bar stays close to your legs", "Stop when your back wants to round"], "Hamstrings help through the bottom of the pedal stroke.", ["rdl", "romanian", "bb rdl", "stiff leg deadlift", "rumuniška trauka", "rumuniška mirties trauka"]],
  ["dbrdl", "Dumbbell Romanian deadlift", "glutes", ["dumbbells"], ["Weights slide down along your thighs", "Hips go back, back stays long", "Stand up by squeezing your glutes"], "The same hinge with dumbbells at home.", ["db rdl", "rdl su svarmenimis", "rumuniška trauka su svarmenimis"]],
  ["slrdl", "Single-leg deadlift", "glutes", [], ["Hips stay level, square to the floor", "Reach the back leg long", "Move slowly, hold a wall if you need to"], "Steadies the hip and ankle for running.", ["sl rdl", "sldl", "single leg rdl", "trauka ant vienos kojos", "lėktuvėlis"]],
  ["thrust", "Hip thrust", "glutes", ["barbell", "bench"], ["Shoulder blades on the bench edge", "Shins upright at the top", "Squeeze for a second, ribs down"], "The most direct way to load the glutes.", ["ht", "barbell hip thrust", "hip thrusts", "klubų kėlimas su štanga"]],
  ["gluteb", "Glute bridge", "glutes", [], ["Feet flat, heels close to your hips", "Squeeze your glutes to lift", "Ribs down, don't arch your back"], "Wakes the glutes up before a ride or a run.", ["bridge", "hip bridge", "tiltelis", "dubens kėlimas"]],
  ["bridge", "Single-leg bridge", "glutes", [], ["Press through your heel", "Keep both hips level", "Pause at the top"], "Glute work you can do anywhere.", ["sl bridge", "single leg glute bridge", "tiltelis viena koja"]],
  ["gmarch", "Bridge march", "glutes", [], ["Hold the bridge high", "Lift one knee, then the other", "Hips don't drop or turn"], "Keeps the pelvis level when one leg pushes.", ["glute bridge march", "marching bridge", "tiltelis su žygiavimu"]],
  ["hamwalk", "Hamstring walkout", "glutes", [], ["Start in a bridge, toes up", "Walk your heels out in small steps", "Stop before your hips drop, walk back"], "Strong hamstrings when stretched, where runners get hurt.", ["hamstring walkouts", "bridge walkout", "hamstring slide", "hamstring curl"]],
  ["latwalk", "Side steps with a band", "glutes", ["band"], ["Band just above your knees", "Stay low, small steps", "Knees push out against the band"], "Keeps the knees in line when you tire.", ["lateral band walk", "monster walk", "crab walk", "žingsniai į šoną su guma"]],
  ["clam", "Clamshell with a band", "glutes", ["band"], ["On your side, knees bent, feet together", "Open the top knee, feet stay together", "Don't roll your hips back"], "Small muscles that keep the hip steady.", ["clams", "clamshells", "banded clam", "kriauklė", "kriauklytė"]],
  ["sideleg", "Side leg raise", "glutes", [], ["On your side in one long line", "Lift the top leg, toes forward", "Lower slowly"], "Hip strength for a steady pelvis, no equipment.", ["side lying leg raise", "hip abduction", "kojos kėlimas gulint ant šono"]],
  ["march", "Banded knee drive", "glutes", ["band"], ["Band around both feet", "Pull the knee up to hip height", "Stand tall, don't lean back"], "Hip flexors tire late in long rides and runs.", ["psoas march", "hip flexor march", "knee drive", "kelio kėlimas su guma"]],
  // calves and feet
  ["calf", "Single-leg calf raise", "calves", [], ["Rise as high as you can", "Two seconds down", "Fingertips on the wall for balance only"], "Calves and Achilles take the most load when you run.", ["sl calf raise", "calf raises", "stiebimasis viena koja", "blauzdos viena koja"]],
  ["calf2", "Calf raise", "calves", [], ["Weight over the big toe", "Pause at the top", "Lower all the way down"], "Where to start before going to one leg.", ["calves", "standing calf raise", "stiebimasis", "stiebimaisi", "blauzdos"]],
  ["soleus", "Bent-knee calf raise", "calves", [], ["Knee bent and forward the whole time", "Rise slowly, then lower slowly", "You should feel it low in the calf"], "Trains the soleus, the runner's workhorse.", ["soleus raise", "bent knee calf", "stiebimasis sulenktu keliu"]],
  ["tibraise", "Toe raise at the wall", "calves", [], ["Lean your back on the wall, feet a step out", "Pull your toes up high", "Lower slowly"], "Strong shins help against shin splints.", ["tib raise", "tibialis raise", "pirštų kėlimas", "pėdų kėlimas"]],
  ["pogo", "Pogo hops", "calves", [], ["Stiff ankles, nearly straight knees", "Short, quiet ground contact", "Stop when you lose the bounce"], "Teaches the lower leg to return energy with every step.", ["pogos", "pogo jumps", "ankle hops", "šuoliukai", "šokinėjimas ant pirštų"]],
  // core
  ["plank", "Plank", "core", [], ["Elbows under your shoulders", "Squeeze your glutes", "Keep breathing"], "A steady trunk gives your legs something to push against.", ["front plank", "lenta", "planka"]],
  ["sideplank", "Side plank", "core", [], ["Elbow under your shoulder", "One straight line from head to feet", "Push the hip up, don't let it sag"], "Holds the hips level on every stride.", ["side planks", "šoninė lenta", "šoninė planka", "planka ant šono"]],
  ["deadbug", "Dead bug", "core", [], ["Lower back stays on the floor", "Opposite arm and leg reach away", "Breathe out as you reach"], "Keeps the pelvis still while the legs move.", ["dead bugs", "deadbugs", "vabalas", "vabaliukas"]],
  ["birddog", "Bird dog", "core", [], ["Hands under shoulders, knees under hips", "Reach long, not high", "No twisting in the hips"], "Gentle back strength for time in the saddle.", ["bird dogs", "birddogs", "paukštis šuo", "priešinga ranka ir koja"]],
  ["bear", "Bear hold", "core", [], ["Hands and toes on the floor, knees just off it", "Flat back, push the floor away", "Small, calm breaths"], "Core, hips and shoulders together, like holding a low position.", ["bear plank", "beast hold", "meška", "meškos stovėsena"]],
  ["mclimb", "Mountain climber", "core", [], ["Strong plank, shoulders over hands", "Drive one knee forward, then the other", "Hips stay low"], "Core work that also gets you warm.", ["mountain climbers", "alpinistas", "alpinistai"]],
  ["hollow", "Hollow hold", "core", [], ["Press your lower back into the floor", "Lift shoulders and legs a little", "Bend your knees if your back lifts"], "The hardest plain core hold in the list.", ["hollow body", "hollow body hold", "valtelė", "laivelis"]],
  ["superman", "Superman", "core", [], ["Lie face down, arms forward", "Lift arms and legs a hand's width", "Look at the floor, long neck"], "Back endurance for hours in the drops.", ["supermans", "back extension", "supermenas", "nugaros tiesimas"]],
  ["legraise", "Lying leg raise", "core", [], ["Hands by your hips, back on the floor", "Lower straight legs slowly", "Stop before your back lifts"], "Lower abs and hip flexors under control.", ["leg raises", "lla", "kojų kėlimas", "kojų kėlimas gulint"]],
  ["crunch", "Crunch", "core", [], ["Lower back stays on the floor", "Lift your shoulder blades, hands slide to your knees", "Chin off your chest"], "Plain abs work anyone can do.", ["crunches", "ab crunch", "presas", "atsilenkimai trumpi", "pilvo presas"]],
  ["situp", "Sit-up", "core", [], ["Arms crossed, feet flat", "Roll up all the way", "Lower slowly, don't drop"], "Abs and hip flexors through a long range.", ["sit ups", "situps", "atsilenkimai", "susilenkimai", "atsisėdimai"]],
  ["russian", "Russian twist", "core", [], ["Lean back with a long spine, feet up or down", "Turn your chest, not only your hands", "A weight in your hands makes it harder"], "Trunk rotation under control.", ["russian twists", "seated twist reps", "rusiški sukimai", "rusiški pasisukimai", "liemens sukimai sėdint"]],
  ["pallof", "Pallof press", "core", ["band"], ["Stand side-on to the band", "Press your hands straight out", "Don't let it turn you"], "Teaches your trunk to resist twisting.", ["paloff press", "palloff press", "anti rotation press", "cable pallof press", "pallof spaudimas"]],
  ["abwheel", "Ab wheel", "core", ["wheel"], ["Kneel, ribs down, glutes tight", "Roll out only as far as your back stays flat", "Pull back with your abs"], "The hardest one for your abs. Start with short rolls.", ["ab wheel rollout", "ab rollout", "rollout", "ab roller", "preso ratukas", "ratukas"]],
  ["hangleg", "Hanging leg raise", "core", ["pullbar"], ["Hang still, shoulders down", "Lift your legs without swinging", "Bent knees make it easier"], "Abs, hip flexors and grip at once.", ["hanging leg raises", "hlr", "hanging knee raise", "toes to bar", "kojų kėlimas kabant", "kojų kėlimas prie skersinio", "kojų kėlimas ant skersinio"]],
  ["copenhagen", "Copenhagen plank", "core", ["bench"], ["Top foot on the bench, elbow under your shoulder", "Lift your hips into one line", "Knee on the bench instead makes it easier"], "Strong inner thighs, which protect the groin when you run.", ["copenhagen", "copenhagen planks", "copenhagen side plank", "adductor plank", "kopenhagos lenta", "kopenhagos planka"]],
  // upper body
  ["benchpress", "Bench press", "upper", ["barbell", "bench"], ["Shoulder blades together, feet on the floor", "Bar down to the middle of your chest", "Use a rack or a spotter when it's heavy"], "The basic push for chest and arms.", ["bench", "bp", "barbell bench press", "flat bench", "spaudimas nuo krūtinės", "štangos spaudimas gulint", "štangos spaudimas", "spaudimas ant suoliuko"]],
  ["dips", "Dips", "upper", ["dipbars"], ["Straight arms, shoulders down", "Lower until your elbows make a right angle", "Lean forward a little for more chest"], "Triceps and chest with your own weight.", ["dip", "parallel bar dips", "weighted dips", "dipsai", "atsispaudimai ant lygiagrečių", "lygiagretės", "lygiagrečių atsispaudimai"]],
  ["curl", "Biceps curl", "upper", ["dumbbells"], ["Elbows stay at your sides", "Lift without swinging", "Lower all the way"], "Arms for pulling on the bars.", ["bicep curl", "biceps curls", "bicep curls", "dumbbell curl", "db curl", "curls", "bicepsas", "bicepsui", "rankų lenkimas", "bicepso lenkimai"]],
  ["triext", "Triceps extension", "upper", ["dumbbells"], ["One dumbbell in both hands, over your head", "Lower it behind your head, elbows forward", "Straighten your arms, ribs down"], "Arms that hold you up on long rides.", ["tricep extension", "triceps extensions", "tricep extensions", "overhead triceps extension", "overhead tricep extension", "french press", "tricepsas", "tricepsui", "tricepso tiesimas", "prancūziškas spaudimas"]],
  ["latraise", "Lateral raise", "upper", ["dumbbells"], ["A small bend in your elbows", "Lift out to the side, up to shoulder height", "Lower slowly, light weights are enough"], "The side of the shoulders, which pushing misses.", ["lateral raises", "side raise", "side raises", "db lateral raise", "rankų kėlimas į šonus", "svarmenų kėlimas į šonus", "mostai į šonus"]],
  ["latpull", "Lat pulldown", "upper", ["machines"], ["Hands wider than your shoulders", "Pull the bar to the top of your chest", "Let it up slowly, all the way"], "The way to pull-ups, at any weight.", ["lat pull down", "lat pulldowns", "pulldown", "cable pulldown", "viršutinio bloko trauka", "viršutinis blokas", "trauka iš viršaus"]],
  ["cablerow", "Cable row", "upper", ["machines"], ["Sit tall, knees slightly bent", "Pull the handle to your belly, elbows close", "Don't rock with your back"], "Upper back without tiring your lower back.", ["seated row", "seated cable row", "cable rows", "low row", "horizontali trauka", "apatinio bloko trauka", "trauka sėdint", "apatinis blokas"]],
  ["facepull", "Face pull", "upper", ["band"], ["Band or cable at face height", "Pull towards your ears, elbows high", "Hands end up beside your head"], "Back of the shoulders, for a better posture off the bike.", ["face pulls", "band face pull", "cable face pull", "trauka prie veido", "trauka į veidą"]],
  ["farmer", "Farmer's carry", "upper", ["dumbbells"], ["Heavy weights, tall posture", "Short, steady steps", "Shoulders back, don't lean"], "Grip and trunk under a real load.", ["farmer carry", "farmers walk", "farmer walk", "loaded carry", "ūkininko ėjimas", "ūkininko nešimas", "fermerio ėjimas"]],
  ["burpee", "Burpee", "upper", [], ["Hands down, jump your feet back", "Chest to the floor, then push up", "Feet in and jump up tall"], "The whole body and your lungs in one move.", ["burpees", "berpis", "berpiai", "burpiai"]],
  ["row", "Dumbbell row", "upper", ["dumbbells"], ["Hinge at the hips, flat back", "Pull the elbows to your hips", "Lower under control"], "Holds your position on the bars for hours.", ["db row", "rows", "irklavimas su svarmenimis", "svarmenų trauka"]],
  ["bentrow", "Barbell row", "upper", ["barbell"], ["Hinge until your chest is low", "Pull the bar to your belly", "Don't jerk with your back"], "A strong upper back for climbing out of the saddle.", ["bent over row", "bb row", "pendlay row", "štangos trauka pasilenkus", "irklavimas su štanga"]],
  ["pullup", "Pull-up", "upper", ["pullbar"], ["Palms away from you, a bit wider than your shoulders", "Shoulders down first, then pull your elbows to your ribs", "Lower all the way, no swinging"], "The most upper back for the least time. A band under your feet makes it easier.", ["pull ups", "pullups", "pu", "wide grip pull up", "weighted pull up", "strict pull up", "assisted pull up", "banded pull up", "prisitraukimai", "prisitraukimas", "prisitraukimai prie skersinio", "prisitraukimai su svoriu", "prisitraukimai su guma"]],
  ["chinup", "Chin-up", "upper", ["pullbar"], ["Palms towards you, hands shoulder width", "Pull until your chin is over the bar", "Lower slowly to straight arms"], "The pull-up with more help from your arms, so usually the easier one.", ["chin ups", "chinups", "weighted chin up", "reverse grip pull up", "prisitraukimai atvirkščiu griebimu", "prisitraukimai siauru suėmimu"]],
  ["press", "Overhead press", "upper", ["dumbbells"], ["Weights at your shoulders, ribs down", "Press straight up", "Lower slowly to the shoulders"], "Shoulders that don't tire on rough roads.", ["shoulder press", "db press", "ohp", "military press", "spaudimas virš galvos", "svarmenų spaudimas"]],
  ["pushup", "Push-up", "upper", [], ["Body in one straight line", "Elbows back, not out", "Lower your hips and chest together"], "Upper body support without extra weight to carry.", ["push ups", "pushups", "press up", "atsispaudimai"]],
  ["kneepush", "Push-up on your knees", "upper", [], ["Straight line from knees to head", "Lower your chest, not your belly", "Move to full push-ups when 12 feel easy"], "The way in to full push-ups.", ["knee push up", "knee pushups", "atsispaudimai nuo kelių"]],
  ["incpush", "Push-up on a bench", "upper", ["bench"], ["Hands on the bench edge", "Body in one line", "The higher the bench, the easier"], "Easier than the floor with the same body line.", ["incline push up", "elevated push up", "atsispaudimai nuo suoliuko"]],
  ["floorpress", "Floor press", "upper", ["dumbbells"], ["Knees bent, upper arms on the floor", "Press up until your arms are straight", "Touch the floor softly each rep"], "Chest and arms without a bench.", ["db floor press", "chest press", "db bench", "spaudimas gulint", "svarmenų spaudimas gulint"]],
  ["bandpull", "Band pull-apart", "upper", ["band"], ["Arms straight at shoulder height", "Pull the band to your chest", "Shoulders down, away from your ears"], "Undoes hours of rounded shoulders.", ["pull aparts", "band pull aparts", "gumos tempimas į šonus"]],
];

const MOBILITY: Row[] = [
  // hips
  ["hipflex", "Hip flexor stretch", "hips", [], ["Tuck your pelvis under first", "Shift forward until the front of the hip pulls", "Keep your ribs down"], "Eases hips that stay bent for hours on the bike.", ["kneeling hip flexor", "klubo lenkėjų tempimas"]],
  ["couch", "Couch stretch", "hips", ["bench"], ["Back knee down, foot up on the bench", "Squeeze that glute", "Come upright as far as it lets you"], "The strongest stretch for tight quads and hips.", ["couch", "sofos tempimas"]],
  ["pigeon", "Pigeon", "hips", [], ["Front shin across, back leg long", "Hips level, use a cushion if one hangs", "Fold forward and breathe"], "Reaches deep into the glutes.", ["pigeon pose", "balandis", "balandžio poza"]],
  ["fig4", "Figure four", "hips", [], ["On your back, one ankle over the other knee", "Pull the lower leg towards you", "Keep your tailbone on the floor"], "The gentler pigeon, kind to the knees.", ["figure 4", "supine pigeon", "lying glute stretch", "sėdmenų tempimas"]],
  ["knee", "Knee to chest", "hips", [], ["Pull the knee in gently", "Other foot stays on the floor", "Relax your shoulders"], "Relaxes the glutes and lower back.", ["knee hug", "single knee to chest", "kelį prie krūtinės"]],
  ["butterfly", "Butterfly", "hips", [], ["Soles together, heels close to you", "Sit tall, let the knees drop", "Lean forward from the hips"], "Opens the inner thighs after time in the saddle.", ["seated butterfly", "groin stretch", "drugelis"]],
  ["adductor", "Adductor rock-back", "hips", [], ["On hands and knees, one leg out to the side", "Rock your hips back slowly", "Flat back, small pause at the end"], "Moves the hip and stretches the inner thigh at once.", ["adductor rock", "adductor rockback", "kirkšnių tempimas"]],
  ["deepsq", "Deep squat hold", "hips", [], ["Heels down, raise them on a book if needed", "Knees out over your toes", "Stay relaxed and breathe"], "Takes hips and ankles through their full range.", ["deep squat", "malasana", "gilus pritūpimas"]],
  ["legswing", "Leg swings", "hips", [], ["Hold on to something", "Swing from the hip, relaxed knee", "A little higher each time"], "Loosens the hips in a minute before a run.", ["leg swing", "mostai kojomis", "mostai"]],
  // thighs
  ["quad", "Standing quad stretch", "thighs", [], ["Knees close together", "Stand tall, don't arch your back", "Hold a wall if you wobble"], "Easy to do anywhere, right after a ride or run.", ["quad stretch", "keturgalvio tempimas"]],
  ["hamst", "Seated hamstring stretch", "thighs", [], ["Fold from the hips, long back", "Soft knees are fine", "Ease in as you breathe out"], "Helps you hold a low position comfortably.", ["seated forward fold", "sit and reach", "užpakalinių šlaunų tempimas"]],
  ["hamstand", "Heel on a bench", "thighs", ["bench"], ["One heel up, both hips facing forward", "Lean from the hips, flat back", "Pull your toes back a little for more"], "One leg at a time, so you feel which side is tighter.", ["standing hamstring stretch", "kulnas ant suoliuko"]],
  ["fold", "Standing forward fold", "thighs", [], ["Soft knees, hang from the hips", "Let your head and arms go heavy", "Come up slowly"], "Lets the whole back of the body go.", ["forward fold", "rag doll", "toe touch", "lenkimasis į priekį"]],
  // calves and ankles
  ["calfst", "Calf stretch at the wall", "ankles", [], ["Back heel stays down", "Toes point straight at the wall", "Lean in with a straight back knee"], "Keeps the ankles moving freely for running.", ["calf stretch", "gastroc stretch", "blauzdų tempimas"]],
  ["soleusst", "Low calf stretch", "ankles", [], ["Step in closer, bend both knees", "Back heel stays down", "You should feel it near the Achilles"], "Reaches the part of the calf the straight-leg one misses.", ["soleus stretch", "bent knee calf stretch", "achilo tempimas"]],
  ["anklerock", "Knee to wall", "ankles", [], ["Front foot a hand's width from the wall", "Push the knee over the toes, heel down", "Slow and smooth, no forcing"], "More ankle range for squats and hills.", ["ankle rocks", "ankle mobility", "dorsiflexion rock", "kelis prie sienos"]],
  // back and shoulders
  ["child", "Child's pose", "back", [], ["Sit back towards your heels", "Reach your hands forward", "Slow breaths into your back"], "A calm way to unload the back after a long ride.", ["childs pose", "vaiko poza"]],
  ["cobra", "Cobra", "back", [], ["Hands under your shoulders, hips down", "Lift your chest with your back first", "Shoulders away from your ears"], "The opposite of the riding position.", ["press up stretch", "upward dog", "kobra"]],
  ["dog", "Downward dog", "back", [], ["Push the floor away, hips high", "Bend the knees if your back rounds", "Let your heels sink slowly"], "Opens the whole back of the body at once.", ["down dog", "šuns poza", "šuo žemyn"]],
  ["lats", "Kneeling lat stretch", "back", ["bench"], ["Kneel, hands or elbows on the bench", "Sit back and let your chest sink", "Ribs down, don't hang in your lower back"], "For shoulders tired of holding the bars.", ["prayer stretch", "bench lat stretch", "nugaros plačiųjų tempimas"]],
  ["openrot", "Open-up rotation", "back", [], ["On hands and knees", "Turn and reach one arm to the ceiling", "Follow your hand with your eyes"], "Gets the upper back turning again.", ["t spine rotation", "thoracic rotation", "thread the needle", "krūtininės dalies sukimas"]],
  ["wgs", "Lunge with rotation", "back", [], ["Long lunge, both hands down", "Turn towards the front leg, arm to the ceiling", "Back leg stays strong and straight"], "Hips, back and hamstrings in one move.", ["world's greatest stretch", "wgs", "spiderman stretch", "įtūpstas su pasukimu"]],
  ["lyingtwist", "Lying twist", "back", [], ["On your back, arms out wide", "Let both knees fall to one side", "Both shoulders stay heavy"], "A relaxed end to any session.", ["supine twist", "spinal twist", "sukimas gulint"]],
  ["seattwist", "Seated twist", "back", [], ["One foot over the other leg", "Sit tall, then turn towards the bent knee", "Turn a bit more as you breathe out"], "Glutes and side of the back together.", ["seated spinal twist", "sukimas sėdint"]],
  ["chest", "Chest opener", "back", [], ["Hands together behind your back", "Straighten your arms and lift them a little", "Chest up, chin level"], "Opens a chest that's been over the bars.", ["chest stretch", "krūtinės tempimas"]],
];

export const EXERCISES: Exercise[] = [...STRENGTH.map((r) => [r, false] as const), ...MOBILITY.map((r) => [r, true] as const)].map(([[id, n, area, kit, cue, why, aka], mob]) => {
  const m = MOVES[id];
  return { id, n, area, mob, kit, cue, why, aka, side: !!m.side || id === "sideplank" || id === "lyingtwist", hold: !!m.hold || id === "farmer", rep: Math.min(6, m.ease ? 6 : m.sec ?? 4) };
});
const BY_ID = new Map(EXERCISES.map((x) => [x.id, x]));
export const exerciseById = (id: string) => BY_ID.get(id) || null;
/** Can be done with what the rider has. */
export const hasKit = (x: Exercise, kit: Kit[]) => x.kit.every((k) => kit.includes(k));
export const needsText = (x: Exercise) => (x.kit.length ? x.kit.map((k, i) => (i ? KIT[k].toLowerCase() : KIT[k])).join(" and ") : "No equipment");
