// Public terms of use for Watts Next. Plain words, and only what's true of the app today. Riders agree to them on the
// consent page (src/watts/account/consent.tsx): after a change that matters, raise CONSENT_V there so everyone is asked again.

import { WATTS_HOST } from "../config.js";
import { WattsMark } from "./art.js";
import { Contact, RUN_BY, legalPage, type Section } from "./legal.js";

const UPDATED = "23 December 2026";

export function termsPage(home: string) {
  const privacy = <a href={`${home}/privacy`}>privacy policy</a>;
  const sections: Section[] = [
    [
      "what",
      "What Watts Next is",
      <>
        <p>
          An app that plans your cycling, running and strength training from your Intervals.icu data, with help from AI.{" "}
          {RUN_BY}, runs it as a personal project. It's being tested with a small group, and each rider is approved by
          hand.
        </p>
        <p>
          It's separate from Intervals.icu, Garmin and the AI companies it works with. None of them run it or are
          responsible for it, and their own terms apply to your accounts there.
        </p>
      </>,
    ],
    [
      "health",
      "Your health comes first",
      <>
        <p>
          Watts Next gives training suggestions. It isn't a doctor or a medical device, and it can't tell whether you're
          ill or injured. Its readiness score is an estimate from your watch's numbers.
        </p>
        <p>
          Check with a doctor before you start if you have a heart condition, another illness or an injury, if you're
          pregnant, or if you haven't trained for a long time. Stop and get help if you feel chest pain, dizziness or
          anything else that worries you. You decide whether a workout is right for you that day, and you're responsible
          for riding and running safely.
        </p>
      </>,
    ],
    [
      "ai",
      "The coach is an AI",
      <p>
        The coach's answers, notes and some of the plan are written by AI. It can be wrong, even when it sounds sure.
        Look at a workout before you do it, and don't rely on the coach for medical, nutrition or safety decisions.
      </p>,
    ],
    [
      "account",
      "Your account",
      <>
        <p>
          You need to be 18 or older and have your own Intervals.icu account. Use Watts Next for your own training only,
          and keep your sign-in and any keys you add to yourself.
        </p>
        <p>If you add an Anthropic key, Anthropic charges you for what the coach uses. Set a spending limit there.</p>
      </>,
    ],
    [
      "fair",
      "Fair use",
      <p>
        Please don't try to get into other people's data, overload the app, get around its limits, or use it for
        anything illegal. Only send photos you're allowed to share. There are daily limits on the AI, so that there's
        enough for everyone.
      </p>,
    ],
    [
      "data",
      "Your data",
      <p>
        Your data stays yours. Watts Next may use it only to run the app for you, as the {privacy} says. Workouts it
        plans are saved to your Intervals.icu calendar.
      </p>,
    ],
    [
      "changes-app",
      "It's a test version",
      <>
        <p>
          Things can change, break or be lost, and Watts Next may stop one day. If it's going to close, you'll see a
          notice in the app first, where that's possible, so you can save what you want to keep.
        </p>
        <p>
          It's free now. If that changes, you'll be asked first, and you won't be charged for anything you didn't agree
          to.
        </p>
      </>,
    ],
    [
      "leaving",
      "Leaving",
      <p>
        You can leave at any time with <b>Delete my Watts Next data</b> in Settings. Your access can be ended too, for
        example if you break these terms or haven't used the app for a long time.
      </p>,
    ],
    [
      "liability",
      "Who is responsible for what",
      <>
        <p>
          Watts Next is free and offered as it is, without a promise that it's always available, right or suited to you.
          As far as the law allows, the person who runs it isn't liable for losses that come from using it.
        </p>
        <p>
          This doesn't limit anything the law says can't be limited, such as responsibility for harm caused on purpose
          or by gross negligence, or for injury where the law requires it. The rights you have as a consumer in the
          country where you live stay as they are. Otherwise the law of Lithuania applies.
        </p>
      </>,
    ],
    [
      "changes",
      "Changes to these terms",
      <p>
        When something here changes in a way that matters, Watts Next shows you the new terms and asks again before you
        go on. The date at the top says when they last changed.
      </p>,
    ],
    [
      "contact",
      "Contact",
      <p>
        Questions? Write to <Contact />.
      </p>,
    ],
  ];
  return legalPage({
    title: "Terms of use",
    name: "Watts Next",
    icon: <WattsMark />,
    home: home + "/",
    lead: "What you can expect from Watts Next, and what it expects from you.",
    updated: UPDATED,
    short: [
      ["Not medical advice", "It suggests training. You decide what's right for your body."],
      ["The coach can be wrong", "It's an AI, so look at a workout before you do it."],
      ["Free, and still being tested", "Things can change or break. You won't be charged without being asked."],
      ["Leave when you like", "Delete your data in Settings at any time."],
    ],
    sections,
    end: (
      <>
        These terms cover Watts Next at <b>{WATTS_HOST}</b>.
      </>
    ),
  });
}
