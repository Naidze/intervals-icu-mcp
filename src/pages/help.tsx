// The friend-facing setup guide in the Instructions dialog (layout.tsx). FRIENDS.md is the same guide as a file: change both.

export const Help = () => (
  <>
    <p>
      Send Claude or ChatGPT a photo of the whiteboard, or ask about your training, e.g.{" "}
      <i>"how were my last 2 weeks?"</i> or <i>"suggest tomorrow's ride"</i>. Workouts land on your Intervals.icu
      calendar, then in Zwift, on your Garmin or on your Wahoo. Setup is one-time and takes about 10 minutes.
    </p>

    <h3>1. Intervals.icu</h3>
    <ol>
      <li>
        Create a free account at <b>intervals.icu</b> if you don't have one yet.
      </li>
      <li>
        Go to <b>Settings</b> and connect the devices you use:
        <ul>
          <li>
            <b>Zwift:</b> click Connect. Workouts for the next 7 days show up in Zwift under Workouts → Custom →
            Intervals.icu.
          </li>
          <li>
            <b>Garmin:</b> click Connect and allow it to upload workouts and download activities and wellness (sleep,
            HRV, resting heart rate).
          </li>
          <li>
            <b>Wahoo:</b> click Connect, turn on <b>Upload planned workouts</b>, and set the workout type filter to{" "}
            <b>Ride</b>.
          </li>
        </ul>
      </li>
      <li>
        Check that your <b>FTP</b> is correct in Intervals.icu, because workouts are set as a percentage of FTP. For
        Zwift, your FTP should match in both apps.
      </li>
    </ol>

    <h3>2. Join</h3>
    <ol>
      <li>
        On this page, enter the invite code you were given and press <b>Connect Intervals.icu</b>. Sign in on
        intervals.icu and allow access.
      </li>
      <li>
        The next page shows the connector URL. It's the same for everyone; signing in with Intervals.icu is what makes
        it yours.
      </li>
    </ol>

    <h3>3a. Claude</h3>
    <p class="note">Set this up on claude.ai in a web browser. After that, it works from the Claude mobile app too.</p>
    <ol>
      <li>
        Go to <b>Settings → Connectors → Add custom connector</b>. Name it <b>Intervals.icu</b>, paste the connector
        URL, and save. Leave the OAuth fields empty.
      </li>
      <li>
        Press <b>Connect</b> and sign in with Intervals.icu.
      </li>
      <li>In a chat, check that the Intervals.icu connector is switched on in the tools/connectors menu.</li>
    </ol>

    <h3>3b. ChatGPT</h3>
    <p class="note">
      Set this up on chatgpt.com in a web browser. After that, it works from the ChatGPT mobile app too.
    </p>
    <ol>
      <li>
        Go to <b>Settings → Plugins → Add → Add custom MCP server</b>.
      </li>
      <li>
        Name it <b>Intervals.icu</b>, paste the connector URL, choose <b>OAuth</b>, save, and sign in with
        Intervals.icu.
      </li>
      <li>
        In a chat, check that the Intervals.icu plugin is switched on. ChatGPT may ask you to approve each save. That's
        expected.
      </li>
    </ol>
    <p class="note">
      Had a personal URL ending in /mcp/… before? It no longer works. Remove that connector and add the new one; you're
      still a member, so no invite code is needed.
    </p>

    <h3>4. Use it</h3>
    <p>
      Send a photo of the board and say something like <i>"add this for tomorrow"</i>. You'll be shown the workout that
      was read. Check it, then reply <b>yes</b>.
    </p>
    <ul>
      <li>
        You can also ask for advice, e.g. <i>"look at my last 2 weeks and suggest tomorrow's ride"</i> or{" "}
        <i>"how has my fitness changed since summer?"</i>. It reads your Intervals.icu history, fitness, fatigue and
        form, and only saves a workout after you say yes.
      </li>
      <li>
        A new photo for the same date <b>replaces</b> that day's workout instead of adding a second one.
      </li>
      <li>
        You can change or remove planned workouts too, e.g. <i>"move Saturday's ride to Sunday"</i>,{" "}
        <i>"make tomorrow's intervals 3x10 instead"</i> or <i>"delete Friday's workout"</i>. You'll be asked to confirm
        first.
      </li>
      <li>
        You can also add notes, races and sick or holiday days, e.g. <i>"add a note on Friday that I'm travelling"</i>,
        rate a finished ride (<i>"set yesterday's RPE to 8"</i>), log how you feel, or use your Intervals.icu workout
        library (<i>"plan next week using my library for the hard days"</i>).
      </li>
      <li>
        <b>Strength workouts</b> go onto your Intervals calendar, but Garmin receives them only as timed steps, without
        exercise names.
      </li>
      <li>
        <b>Wahoo</b> doesn't support ramps, so warm-ups show as a fixed power target.
      </li>
    </ul>
  </>
);
