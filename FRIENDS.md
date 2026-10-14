# Workout photo → Intervals.icu → your devices

Take a photo of the whiteboard and send it to Claude or ChatGPT. The workout lands on your Intervals.icu calendar, then in Zwift, on your Garmin, or on your Wahoo.

Setup is one-time and takes about 10 minutes. The same guide is behind the **Instructions** button on the join page.

## 1. Intervals.icu

1. Create a free account at **intervals.icu** if you don't have one yet.
2. Go to **Settings** and connect the devices you use:
   - **Zwift:** click Connect. Workouts for the next 7 days show up in Zwift under Workouts → Custom → Intervals.icu.
   - **Garmin:** click Connect and allow it to upload workouts.
   - **Wahoo:** click Connect, turn on **Upload planned workouts**, and set the workout type filter to **Ride**.
3. Check that your **FTP** is correct in Intervals.icu, because workouts are set as a percentage of FTP. For Zwift, your FTP should match in both apps.
4. Go to **Settings → Developer Settings** and copy your **API key**.

## 2. Get your personal connector

1. Open the join link you were sent, and enter the invite code and your API key.
2. Copy the URL it shows you. **It's shown only once, so keep it private.** Anyone who has it can add workouts to your calendar.
   - Lost it? Join again. You'll get a new URL and the old one stops working.

You can use the same URL in Claude and ChatGPT.

## 3a. Claude

Set this up on claude.ai in a web browser. After that, it works from the Claude mobile app too.

1. Go to **Settings → Connectors → Add custom connector**. Name it **Intervals.icu**, paste your URL, and save. Leave the OAuth fields empty.
2. In a chat, check that the Intervals.icu connector is switched on in the tools/connectors menu.

## 3b. ChatGPT

You need a paid plan (Plus, Pro, Business or Education). Set this up on chatgpt.com in a web browser.

1. Go to **Settings → Apps → Advanced settings** and turn on **Developer mode**.
2. Click **Create app**. Name it **Intervals.icu**, paste your URL, set authentication to **No authentication**, and create it.
3. In each new chat, open **+** → **Developer mode** and select the Intervals.icu app. ChatGPT will ask you to approve each save; that's expected.

## 4. Use it

Send a photo of the board and say something like *"add this for tomorrow"*. You'll be shown the workout that was read. Check it, then reply **yes**.

- A new photo for the same date **replaces** that day's workout instead of adding a second one.
- **Strength workouts** go onto your Intervals calendar, but Garmin receives them only as timed steps, without exercise names.
- **Wahoo** doesn't support ramps, so warm-ups show as a fixed power target.
