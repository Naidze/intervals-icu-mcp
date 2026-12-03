# Workout photo → Intervals.icu → your devices

Send Claude or ChatGPT a photo of the whiteboard, or ask about your training, e.g. *"how were my last 2 weeks?"* or *"suggest tomorrow's ride"*. Workouts land on your Intervals.icu calendar, then in Zwift, on your Garmin, or on your Wahoo.

Setup is one-time and takes about 10 minutes. The same guide is behind the **Instructions** button on the join page.

## 1. Intervals.icu

1. Create a free account at **intervals.icu** if you don't have one yet.
2. Go to **Settings** and connect the devices you use:
   - **Zwift:** click Connect. Workouts for the next 7 days show up in Zwift under Workouts → Custom → Intervals.icu.
   - **Garmin:** click Connect, and allow it to upload workouts and download activities and wellness (sleep, HRV, resting heart rate).
   - **Wahoo:** click Connect, turn on **Upload planned workouts**, and set the workout type filter to **Ride**.
3. Check that your **FTP** is correct in Intervals.icu, because workouts are set as a percentage of FTP. For Zwift, your FTP should match in both apps.

## 2. Get your personal connector

1. Open the join link you were sent, enter the invite code, and press **Connect Intervals.icu**. Sign in on intervals.icu and allow access. (Or paste your API key from Intervals.icu → Settings → Developer Settings instead.)
2. Copy the URL it shows you. **It's shown only once, so keep it private.** Anyone who has it can add workouts to your calendar.
   - Lost it? Join again. You'll get a new URL and the old one stops working.

You can use the same URL in Claude and ChatGPT.

## Garmin

Connect Garmin in Intervals.icu (step 1). Your rides, sleep, HRV and resting heart rate then reach Claude or ChatGPT through Intervals.icu.

Optional: to also let Claude or ChatGPT read stress, Body Battery and Garmin's own sleep and HRV detail, add your own [Garmin Personal API key](https://connect.garmin.com/app/settings/personalApiToken) at `/garmin` (with your connector URL) or in Watts Next Settings. It's used only to read your own Garmin data. Refresh the connector afterwards to see the Garmin tools.

## 3a. Claude

Set this up on claude.ai in a web browser. After that, it works from the Claude mobile app too.

1. Go to **Settings → Connectors → Add custom connector**. Name it **Intervals.icu**, paste your URL, and save. Leave the OAuth fields empty.
2. In a chat, check that the Intervals.icu connector is switched on in the tools/connectors menu.

## 3b. ChatGPT

Set this up on chatgpt.com in a web browser. After that, it works from the ChatGPT mobile app too.

1. Go to **Settings → Plugins → Add → Add custom MCP server**.
2. Name it **Intervals.icu**, paste your URL, choose no authentication, and save.
3. In a chat, check that the Intervals.icu plugin is switched on. ChatGPT may ask you to approve each save. That's expected.

## 4. Use it

Send a photo of the board and say something like *"add this for tomorrow"*. You'll be shown the workout that was read. Check it, then reply **yes**.

- You can also ask for advice, e.g. *"look at my last 2 weeks and suggest tomorrow's ride"* or *"how has my fitness changed since summer?"*. It reads your Intervals.icu history, fitness, fatigue and form, and only saves a workout after you say yes.
- A new photo for the same date **replaces** that day's workout instead of adding a second one.
- You can change or remove planned workouts too, e.g. *"move Saturday's ride to Sunday"*, *"make tomorrow's intervals 3x10 instead"* or *"delete Friday's workout"*. You'll be asked to confirm first.
- **Strength workouts** go onto your Intervals calendar, but Garmin receives them only as timed steps, without exercise names.
- **Wahoo** doesn't support ramps, so warm-ups show as a fixed power target.
