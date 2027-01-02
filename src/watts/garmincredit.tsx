// "Data from Garmin": Garmin asks for its name, and the device's where it's known, right by the title of whatever shows its
// data or is worked out from it, pictures and the coach's answers included (its API Brand Guidelines). Never in a tooltip
// or a closed section.

/** "Garmin Edge 540"; "Garmin" when the device isn't known. */
export const garminName = (device?: string | null) => {
  const model = String(device || "")
    .replace(/^garmin\b\s*/i, "")
    .trim();
  return model && !/^unknown/i.test(model) ? `Garmin ${model}` : "Garmin";
};

/** The line under a title. */
export const GarminBy = ({ text = "Data from Garmin" }: { text?: string }) => <p class="srcby">{text}</p>;
/** For a score or advice that other data went into as well. */
export const GARMIN_PART = "Based in part on data from Garmin";
/** The same under figures where only "Ready" is worked out from it. */
export const GARMIN_READY = "Ready: based in part on data from Garmin";
