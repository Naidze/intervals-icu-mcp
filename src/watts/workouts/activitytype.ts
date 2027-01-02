// Intervals.icu's activity type for one of Garmin's ("road_biking", "indoor_cycling").

export function typeOf(key: any) {
  const k = String(key || "");
  if (/virtual|indoor_cycling/.test(k)) return "VirtualRide";
  if (/cycling|biking|ride|bmx|gravel/.test(k)) return "Ride";
  if (/run/.test(k)) return "Run";
  if (/strength/.test(k)) return "WeightTraining";
  if (/swim/.test(k)) return "Swim";
  if (/walk/.test(k)) return "Walk";
  if (/hik/.test(k)) return "Hike";
  return "Workout";
}
