// The Coach page: chat with the AI coach (ai-config.js) about your training; it can move, swap and skip rides for you.

import { thrOn } from "../place.js";
import { calendarFailed, report } from "../messages/alerts.js";
import { AI_LIMITS } from "../account/rider.js";
import { redirect, plainDates } from "../../util.js";
import { logChanges } from "../plan/adapt.js";
import { aiSteps, aiTrouble, hasCoachAI, stepName } from "./ai.js";
import { chat } from "./chat.js";
import { HOVER_JS } from "../workouts/graph.js";
import { figureSrc, wattsPage } from "../ui/layout.js";
import { Raw, render } from "../../jsx.js";
import { mdHtml } from "../ui/markdown.js";
import { DraftCard, draftCard, WorkoutChoices } from "../ui/cards.js";
import {
  dayName,
  draftForHistory,
  draftReply,
  isNo,
  isYes,
  photoFromForm,
  readPhoto,
  reviseDraft,
  saveDraft,
  thumbFromForm,
  visionModel,
  withThr,
} from "../workouts/photo.js";
import { updateRecord } from "../record.js";
import { loadPlan, otherEvents, savePlan, syncPlan } from "../plan/sync.js";
import { RUN_BUDGET_MS, runDaily } from "../today/daily.js";
import { usesGarmin } from "../account/account.js";
import { getSnapshot } from "../garmin/garminready.js";
import { GARMIN_PART, GarminBy } from "../garmin/garmincredit.js";
import { loadBrain, saveBrain } from "./brain.js";
import { loadSuggest, saveSuggest, gymToday, suggestInputs, suggestToday } from "../today/suggest.js";
import { dailyAnswer, dailyContext } from "./dailycoach.js";
import { loadKit, loadOwn } from "../strength/gym.js";
import type { Env } from "../../types.js";
import { hasClaude } from "./claude.js";

export const CHAT_KEY = "watts:chat";
// The server answers within about 50 s (see chat in chat.ts); the page waits a bit longer, then checks back.
const CLIENT_WAIT_MS = 55000,
  POLL_MS = 4000,
  POLL_TRIES = 8;
// Shown under an answer from the second AI.
export const noteOf = (m: any) => m.viaNote || "";
// Another model than the usual first one answered: say which.
const viaNote = (out: any) =>
  `Answered by ${stepName({ ai: out.via, model: out.model })} (${out.firstWhy || `${stepName(out.first)} was unavailable`})`;
// "Claude Haiku 5.5 (or Gemma 4 and Llama 4 Scout when it's slow or busy)"
export function chatModels(env: Env) {
  const names = [...new Set(aiSteps(env, "chat").map(stepName))];
  if (!names.length) return "the AI";
  const rest = names.slice(1);
  return `${names[0]}${rest.length ? ` (or ${rest.length > 1 ? `${rest.slice(0, -1).join(", ")} and ${rest.at(-1)}` : rest[0]} when it's slow or busy)` : ""}`;
}
export const SUGGESTIONS = [
  "Why is today's workout what it is?",
  "I'm away this weekend, can you rearrange my week?",
  "I only have 45 minutes today.",
  "Which strength or mobility session fits this week?",
  "How is my training going?",
];
/** What an empty chat says. */
export const EMPTY =
  "Ask about today's workout, your week, how training is going, or ask for changes, like moving rides around a trip. Got a workout on a whiteboard or in your notes? Send a photo with the camera button and the coach turns it into a planned workout.";
// For riders on daily suggestions (no plan).
export const DAILY_EMPTY =
  "Ask about today's suggestion, how training is going, or for a different workout today: shorter, easier, harder or the other sport.";
export const DAILY_SUGGESTIONS = [
  "Why this workout today?",
  "I only have 30 minutes today.",
  "Can I do a run instead?",
  "How is my training going?",
];

// In the browser it works like a messenger: your message shows and the box clears straight away, a typing
// indicator shows while the coach answers, and the box stays usable, so you can write the next message (it's
// sent once the coach has answered). Enter sends on a computer (Shift+Enter for a new line); on a phone Enter
// is a new line and the arrow sends. A failed answer gets a Retry button that sends the same message again.
// Without JavaScript the forms still post and the page reloads as before.
// If the answer doesn't come back (a phone drops a long request, or the network blips), the page asks the
// server whether the reply to this message (its id `cid`) has landed, for a little while, before giving up.
// The camera button sends a workout photo (on a phone it offers the camera or the photo library): the page shrinks
// it (1600 px JPEG for reading, a small copy for the chat history) and sends it like a message, with whatever is
// typed in the box as its caption. The answer can carry a preview card (cards.tsx DraftCard) whose Save / Cancel
// buttons post in the background and swap the card for the result.
const CHAT_JS = `
(function () {
  var chat = document.getElementById("chat"),
    ask = document.getElementById("ask"),
    q = document.getElementById("q"),
    go = document.getElementById("go"),
    queue = [],
    busy = false,
    desk = window.matchMedia && matchMedia("(hover:hover) and (pointer:fine)").matches;
  function bottom(smooth) {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }
  function near() {
    return window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160;
  }
  function bubble(cls, text, small, html) {
    var d = document.createElement("div");
    d.className = "msg " + cls;
    if (html) {
      var x = document.createElement("div");
      x.className = "md";
      x.innerHTML = html;
      d.appendChild(x);
    } else d.textContent = text;
    if (small) {
      var s = document.createElement("small");
      s.textContent = small;
      d.appendChild(s);
    }
    var n = chat.querySelector("p.note");
    if (n) n.remove();
    chat.appendChild(d);
    var w = chat.querySelector(".typing");
    if (w && w !== d) chat.appendChild(w);
    return d;
  }
  function grow() {
    q.style.height = "auto";
    q.style.height = Math.min(q.scrollHeight + 2, 160) + "px";
    go.disabled = !q.value.trim();
  }
  function typing(photo) {
    var t = bubble("model typing", "");
    t.innerHTML =
      "<i></i><i></i><i></i>" +
      (photo ? '<span class="tlabel">Reading your photo</span>' : '<span class="sr">Coach is typing</span>');
    return t;
  }
  function hov() {
    if (window.wnHover) window.wnHover();
    if (document.querySelector("canvas[data-still]")) {
      if (!document.querySelector('script[src*="figure.js"]')) {
        var s = document.createElement("script");
        s.src = chat.dataset.fig;
        document.body.appendChild(s);
      } else document.dispatchEvent(new Event("wn:stills"));
    }
  }
  function card(d, o) {
    if (o.card) {
      d.classList.add("pmsg");
      d.insertAdjacentHTML("beforeend", o.card);
    }
    (o.updates || []).forEach(function (u) {
      var c = document.getElementById("pc-" + u.id);
      if (c) c.outerHTML = u.html;
    });
    hov();
  }
  function show(t, o, m) {
    var stay = near();
    t.remove();
    var n = [];
    if (o.changes && o.changes.length) n.push("Changed: " + o.changes.join(" "));
    if (o.memNote) n.push(o.memNote);
    if (o.viaNote) n.push(o.viaNote);
    var d = bubble(o.error ? "model err" : "model", o.reply, n.join(" · "), o.html);
    card(d, o);
    if (o.error) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "retry";
      b.textContent = "Retry";
      b.onclick = function () {
        d.remove();
        m.retry = true;
        queue.unshift(m);
        next();
      };
      d.appendChild(b);
    }
    if (stay) bottom(true);
  }
  function post(m) {
    var fd = new FormData();
    fd.append("q", m.text);
    fd.append("cid", m.cid);
    if (m.retry) fd.append("retry", "1");
    if (m.photo) {
      fd.append("photo", m.photo);
      fd.append("thumb", m.thumb);
    }
    var ac = window.AbortController ? new AbortController() : null,
      timer =
        ac &&
        setTimeout(function () {
          ac.abort();
        }, ${CLIENT_WAIT_MS});
    return fetch(ask.action, {
      method: "POST",
      body: fd,
      headers: { accept: "application/json" },
      credentials: "same-origin",
      signal: ac ? ac.signal : undefined,
    })
      .then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      })
      .then(
        function (o) {
          return o.pending ? wait(m.cid, ${POLL_TRIES}, true) : o;
        },
        function () {
          return wait(m.cid, ${POLL_TRIES}, false);
        },
      )
      .then(function (o) {
        if (timer) clearTimeout(timer);
        return o;
      });
  }
  function wait(cid, max, reached) {
    var tries = 0;
    function check() {
      return fetch(ask.action + "/reply?cid=" + cid, {
        headers: { accept: "application/json" },
        credentials: "same-origin",
        cache: "no-store",
      })
        .then(function (r) {
          reached = true;
          return r.ok ? r.json() : { pending: true };
        })
        .catch(function () {
          return { pending: true };
        })
        .then(function (o) {
          if (!o.pending) return o;
          if (++tries > max || (!reached && navigator.onLine === false))
            return {
              error: true,
              reply: reached
                ? "The coach didn't answer in time. If you asked for a change, check the Plan page before trying again."
                : "Couldn't reach the coach. Check your connection and try again.",
            };
          return new Promise(function (r) {
            setTimeout(r, ${POLL_MS});
          }).then(check);
        });
    }
    return check();
  }
  function next() {
    if (busy || !queue.length) return;
    busy = true;
    var m = queue.shift(),
      t = typing(m.photo);
    bottom(true);
    post(m)
      .then(
        function (o) {
          show(t, o, m);
        },
        function () {
          show(t, { error: true, reply: "Couldn't reach the coach. Check your connection." }, m);
        },
      )
      .then(function () {
        busy = false;
        next();
      });
  }
  function send(text) {
    text = (text || "").trim();
    if (!text) return;
    bubble("user", text);
    queue.push({ text: text, cid: Date.now().toString(36) + Math.random().toString(36).slice(2, 8) });
    bottom(true);
    next();
  }
  var pf = document.getElementById("photo");
  function shrink(f, max, qu) {
    return new Promise(function (ok, no) {
      var u = URL.createObjectURL(f),
        img = new Image();
      img.onload = function () {
        var s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)),
          c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * s));
        c.height = Math.max(1, Math.round(img.naturalHeight * s));
        var x = c.getContext("2d");
        x.fillStyle = "#fff";
        x.fillRect(0, 0, c.width, c.height);
        x.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        ok(c.toDataURL("image/jpeg", qu));
      };
      img.onerror = function () {
        URL.revokeObjectURL(u);
        no();
      };
      img.src = u;
    });
  }
  if (pf)
    pf.addEventListener("change", function () {
      var f = pf.files && pf.files[0];
      if (!f) return;
      var text = q.value.trim();
      q.value = "";
      grow();
      Promise.all([shrink(f, 1600, 0.82), shrink(f, 400, 0.7)]).then(
        function (r) {
          pf.value = "";
          var d = bubble("user", text),
            im = document.createElement("img");
          im.className = "pthumb";
          im.alt = "Workout photo";
          im.src = r[1];
          d.insertBefore(im, d.firstChild);
          queue.push({
            text: text,
            photo: r[0],
            thumb: r[1],
            cid: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
          });
          bottom(true);
          next();
        },
        function () {
          pf.value = "";
          bubble("model err", "Couldn't open that photo. Try another one, or take a screenshot of it.");
          bottom(true);
        },
      );
    });
  chat.addEventListener("submit", function (e) {
    var f = e.target,
      choose = f.classList.contains("pchoose"),
      back = f.classList.contains("pback"),
      picking = choose || back;
    if (!picking && !f.classList.contains("psave")) return;
    e.preventDefault();
    var fd = new FormData(f),
      b = e.submitter,
      c = f.closest(".pcard"),
      bs = c.querySelectorAll("button"),
      msg = c.closest(".msg"),
      saving = !picking && b && b.value === "save";
    if (choose) fd.set("pick", (b || bs[0]).value);
    else if (!back) fd.set("pact", b ? b.value : "save");
    for (var i = 0; i < bs.length; i++) bs[i].disabled = true;
    if (saving) b.textContent = "Saving…";
    fetch(f.action, { method: "POST", body: fd, headers: { accept: "application/json" }, credentials: "same-origin" })
      .then(function (r) {
        return r.json();
      })
      .then(function (o) {
        if (o.error) throw new Error(o.error);
        if (o.card) {
          var id = c.id;
          c.outerHTML = o.card;
          hov();
          // A saved or cancelled card folds up: keep what's left of it in view.
          var n = document.getElementById(id);
          if (n && (n.classList.contains("off") || n.classList.contains("saved")))
            n.scrollIntoView({ block: "nearest" });
          if (picking) {
            var md = msg.querySelector(".md");
            if (md) md.innerHTML = o.html;
            var focus = n.querySelector(back ? "button.pchoice" : "h2");
            if (focus) {
              if (!back) focus.tabIndex = -1;
              focus.focus({ preventScroll: true });
            }
            msg.scrollIntoView({ block: "nearest" });
          }
        }
      })
      .catch(function (err) {
        for (var i = 0; i < bs.length; i++) bs[i].disabled = false;
        if (saving) b.textContent = "Save";
        var p = c.querySelector("p.perr");
        if (!p) {
          p = document.createElement("p");
          p.className = "perr";
          p.setAttribute("role", "alert");
          f.parentNode.insertBefore(p, f);
        }
        p.textContent =
          err.message && err.message.startsWith("That workout")
            ? err.message
            : "Couldn't reach the coach. Check your connection and try again.";
      });
  });
  ask.addEventListener("submit", function (e) {
    e.preventDefault();
    var v = q.value;
    q.value = "";
    grow();
    if (desk) q.focus();
    send(v);
  });
  document.querySelector(".sugg").addEventListener("submit", function (e) {
    e.preventDefault();
    if (e.submitter) send(e.submitter.value);
  });
  q.addEventListener("input", grow);
  // Opened from "Ask" on a ride debrief: the question waits in the box, to send or change.
  var pre = new URLSearchParams(location.search).get("ask");
  if (pre) {
    q.value = pre.slice(0, 1000);
    grow();
    q.focus();
    history.replaceState(null, "", location.pathname);
  }
  q.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" || e.isComposing) return;
    if (e.metaKey || e.ctrlKey || (desk && !e.shiftKey)) {
      e.preventDefault();
      ask.requestSubmit ? ask.requestSubmit() : ask.dispatchEvent(new Event("submit", { cancelable: true }));
    }
  });
  // Back on the page while the coach is still answering a message: keep the dots and wait for its answer.
  var w = chat.querySelector(".typing[data-cid]");
  if (w) {
    busy = true;
    var wm = { text: w.getAttribute("data-q") || "", cid: w.getAttribute("data-cid") };
    wait(wm.cid, +w.getAttribute("data-tries") || ${POLL_TRIES}, true)
      .then(function (o) {
        show(w, o, wm);
      })
      .then(function () {
        busy = false;
        next();
      });
  }
  // A message that never got an answer (the coach was cut off): Retry asks again.
  var lost = chat.querySelector(".msg.err[data-cid] .retry");
  if (lost) {
    var ld = lost.parentNode;
    lost.onclick = function () {
      ld.remove();
      queue.unshift({ text: ld.getAttribute("data-q") || "", cid: ld.getAttribute("data-cid"), retry: true });
      next();
    };
  }
  grow();
  if (chat.querySelector(".msg")) bottom(false);
})();
`;

const PhotoIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path
      d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1.3-2h6l1.3 2h1.2A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.9"
      stroke-linejoin="round"
    />
    <circle cx="12" cy="12.5" r="3.4" fill="none" stroke="currentColor" stroke-width="1.9" />
  </svg>
);
const SendIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path
      d="M12 19V5M5 12l7-7 7 7"
      fill="none"
      stroke="currentColor"
      stroke-width="2.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
);

export async function coachPage({ env, base, owner }: any, plan: any, today: string) {
  if (!hasCoachAI(env)) {
    return wattsPage(
      base,
      "Coach",
      <>
        <h1>Coach</h1>
        <p class="sub">
          Chat with an AI coach about your plan. It needs Cloudflare Workers AI (the <code>AI</code> binding in
          wrangler.toml), or your own Anthropic key in Settings.
        </p>
      </>,
      { active: "/coach" },
    );
  }
  // No plan: the coach works for riders on daily suggestions (dailycoach.ts), without photos.
  const daily = !plan && !!(await loadSuggest(env)).prefs;
  if (!plan && !daily) return redirect(base + "/plan/new");
  const msgs = (await env.USERS.get(CHAT_KEY, "json")) || [];
  const list = render(
    msgs.length ? (
      <>
        {msgs.map((m: any) => (
          <Msg m={m} base={base} today={today} />
        ))}
        <Unanswered msgs={msgs} />
      </>
    ) : (
      <p class="note">{daily ? DAILY_EMPTY : EMPTY}</p>
    ),
  );
  return wattsPage(
    base,
    "Coach",
    <>
      <div class="chathead">
        <h1>
          Coach
          <button type="button" class="info" popovertarget="coach-pop" aria-label="About the coach">
            i
          </button>
        </h1>
        {msgs.length ? (
          <form method="post" action={`${base}/coach`} class="clearchat">
            <button class="ghost" type="submit" name="clear" value="1">
              Clear chat
            </button>
          </form>
        ) : null}
      </div>
      {usesGarmin(owner) ? <GarminBy text={GARMIN_PART} /> : null}
      {/* What the coach is and isn't, behind the (i) by the title, so the chat starts right under it. */}
      <div id="coach-pop" popover class="pop">
        <b>About the coach</b>
        <p>Answers come from {chatModels(env)}.</p>
        {daily ? (
          <p>
            It uses your recent training, recovery data and <a href={`${base}/about-you`}>what it knows about you</a>,
            and only changes today's suggestion when you ask.
          </p>
        ) : (
          <p>
            It uses your plan, recovery data and <a href={`${base}/about-you`}>what it knows about you</a>, and only
            changes your plan when you ask.
          </p>
        )}
        <button type="button" class="ghost small" popovertarget="coach-pop" popovertargetaction="hide">
          Got it
        </button>
      </div>
      <div class="chat" id="chat" aria-live="polite" data-fig={figureSrc(base)}>
        <Raw html={list} />
      </div>
      <div class="composer">
        <form method="post" action={`${base}/coach`} class="sugg" aria-label="Suggestions">
          {(daily ? DAILY_SUGGESTIONS : SUGGESTIONS).map((t) => (
            <button type="submit" name="q" value={t}>
              {t}
            </button>
          ))}
        </form>
        <form id="ask" method="post" action={`${base}/coach`} enctype="multipart/form-data">
          {daily ? null : (
            <>
              <input type="file" id="photo" name="photo" accept="image/*" class="sr" />
              <label for="photo" class="pbtn" title="Send a workout photo">
                <PhotoIcon />
                <span class="sr">Send a workout photo</span>
              </label>
            </>
          )}
          <label for="q" class="sr">
            Message
          </label>
          <textarea
            id="q"
            class="ask"
            name="q"
            rows={1}
            maxlength={1000}
            placeholder="Message your coach"
            enterkeyhint="send"
          ></textarea>
          <button id="go" class="send" type="submit" aria-label="Send">
            <SendIcon />
          </button>
        </form>
      </div>
      {list.includes('class="hov"') ? null : <script dangerouslySetInnerHTML={{ __html: HOVER_JS }} />}
      <script dangerouslySetInnerHTML={{ __html: CHAT_JS }} />
    </>,
    { active: "/coach" },
  );
}

// One chat message. A photo you sent shows as a small picture; a workout read from one shows its preview card.
function Msg({ m, base, today }: { m: any; base: string; today: string }) {
  return (
    <div class={`msg ${m.role}${m.error ? " err" : ""}${m.draft || m.choices?.length ? " pmsg" : ""}`}>
      {m.photo ? <img class="pthumb" src={m.photo} alt="Workout photo" /> : null}
      {m.role === "model" && m.text ? (
        <div class="md">
          <Raw html={mdHtml(m.text)} />
        </div>
      ) : (
        m.text
      )}
      {m.changes?.length ? <small>Changed: {m.changes.join(" ")}</small> : null}
      {memNote(m) ? (
        <small>
          {memNote(m)} <a href={`${base}/about-you`}>See what your coach knows</a>
        </small>
      ) : null}
      {noteOf(m) ? <small>{noteOf(m)}</small> : null}
      {m.draft ? (
        <DraftCard base={base} d={m.draft} cid={m.cid || ""} today={today} back={m.choices?.length > 1} />
      ) : m.choices?.length ? (
        <WorkoutChoices base={base} choices={m.choices} cid={m.cid} />
      ) : null}
    </div>
  );
}

// Your last message when it has no answer yet. Within ANSWER_WAIT_MS of sending it the coach may still be typing
// (you left the page and came back): typing dots, and the page checks back for the answer. Later than that the
// answer was lost (cut off): say so, with Retry (not for a photo, which the page no longer has).
const ANSWER_WAIT_MS = 120000;
export function unanswered(msgs: any[], now = Date.now()) {
  const m = [...msgs].reverse().find((x) => x.role === "user");
  if (!m?.cid || msgs.some((x) => x.role === "model" && x.cid === m.cid)) return null;
  const left = ANSWER_WAIT_MS - (now - Date.parse(m.at || "") || 0);
  return {
    m,
    typing: left > 0,
    tries: Math.max(3, Math.ceil(left / POLL_MS)),
    text:
      m.photo !== undefined
        ? "No answer came back for this photo. Send it again if you still need it."
        : "No answer came back for this message.",
  };
}
function Unanswered({ msgs }: { msgs: any[] }) {
  const u = unanswered(msgs);
  if (!u) return null;
  if (u.typing)
    return (
      <div class="msg model typing" data-cid={u.m.cid} data-q={u.m.text} data-tries={String(u.tries)}>
        <i></i>
        <i></i>
        <i></i>
        <span class="sr">Coach is typing</span>
      </div>
    );
  return (
    <div class="msg model err" data-cid={u.m.cid} data-q={u.m.text}>
      {u.text}
      {u.m.photo !== undefined ? null : (
        <button type="button" class="retry">
          Retry
        </button>
      )}
    </div>
  );
}

// What the coach saved to (or took off) your profile with this answer (brain.ts): "Remembered: …".
export function memNote(m: any) {
  const r: any[] = m.remembered || [];
  const saved = r.filter((x) => x.text).map((x) => x.text),
    gone = r.filter((x) => x.forgot).map((x) => x.forgot);
  return [
    saved.length ? `Remembered: ${saved.join("; ").replace(/\.$/, "")}.` : "",
    gone.length ? `Forgot: ${gone.join("; ").replace(/\.$/, "")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

// What the AIs see of a message: a photo as a note, a workout read from one with its steps and whether it's saved.
const historyText = (m: any) => {
  const choices =
    !m.draft && m.choices?.length
      ? `\n(App note, not part of the reply: workout options shown for ${m.choices[0].date}: ${m.choices.map((d: any) => `${d.name} (${d.workoutId})`).join(", ")}. The athlete hasn't chosen one.)`
      : "";
  return (
    (m.photo !== undefined ? `[Photo of a workout]${m.text ? " " + m.text : ""}` : m.text) +
    draftForHistory(m.draft) +
    choices
  );
};
const choiceReply = (choices: any[], today: string) =>
  `Choose a workout for ${dayName(choices[0].date < today ? today : choices[0].date, today)} to see the details.`;

// The newest coach message, if it's a workout preview still waiting for a yes.
const pendingDraft = (msgs: any) => {
  const m = [...msgs].reverse().find((x) => x.role === "model");
  return m?.draft?.status === "pending" ? m : null;
};

export async function coachPost(ctx: any, form: any, today: string, json = false) {
  const { env, base } = ctx;
  if (form.get("clear")) {
    await env.USERS.delete(CHAT_KEY);
    return redirect(base + "/coach");
  }
  const pact = String(form.get("pact") || "");
  if (pact === "save" || pact === "cancel") return draftAction(ctx, form, pact, today, json);
  if (pact === "choose" || pact === "options") {
    const m = await chooseWorkout(ctx, String(form.get("did") || ""), pact, String(form.get("pick") || ""), today);
    if (!json) return redirect(base + "/coach");
    return m
      ? Response.json(replyJson(m, [], base, today), { headers: { "cache-control": "no-store" } })
      : Response.json({ error: CHOICE_MISSING }, { status: 409 });
  }
  const q = String(form.get("q") || "")
    .trim()
    .slice(0, 1000);
  const cid = /^[a-z0-9]{6,24}$/.test(String(form.get("cid") || ""))
    ? String(form.get("cid"))
    : crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const photo = await photoFromForm(form);
  const plan = await loadPlan(env);
  const daily = !plan ? await loadSuggest(env) : null;
  if ((!q && !photo) || !(plan || daily?.prefs) || !hasCoachAI(env))
    return json
      ? Response.json({ reply: "The coach isn't available right now.", changes: [], error: true })
      : redirect(base + "/coach");
  const recent = ((await env.USERS.get(CHAT_KEY, "json")) || []).slice(-19);
  // The same message sent again (the page checking back): the answer it already got.
  const seen = recent.find((m: any) => m.role === "model" && m.cid === cid);
  // Retry after a failed answer: forget the failed try (your message and the error) and ask again.
  // (Also when no answer was saved, e.g. the coach was cut off.)
  const retry = !!form.get("retry");
  if (seen && (!retry || !seen.error))
    return json ? Response.json(replyJson(seen, recent, base, today)) : redirect(base + "/coach");
  // Riders other than the owner have a daily number of coach messages (rider.js).
  if (ctx.aiAllowed && !(await ctx.aiAllowed("chat"))) {
    const text = `That's today's ${AI_LIMITS.chat} coach messages used. The coach is back tomorrow; your plan keeps adapting each morning as usual.`;
    return json ? Response.json({ reply: text, changes: [], error: true }) : redirect(base + "/coach");
  }
  // Already asked and still being answered (the page sent it twice): the page checks back for the answer.
  const thumb = photo ? thumbFromForm(form) : null;
  const user = { role: "user", text: q, at: new Date().toISOString(), ...(photo ? { photo: thumb || "" } : {}), cid };
  // Your message is saved before the coach starts, so it's still there if you leave the page while it types.
  const msgs = await updateRecord<any[]>(env, CHAT_KEY, (now) => {
    const list = now || [];
    if (list.some((m) => m.cid === cid && (!retry || (m.role === "model" && !m.error)))) return undefined;
    return [...list.filter((m) => m.cid !== cid).slice(-19), user];
  });
  if (!msgs) return json ? coachReply(ctx, cid, today) : redirect(base + "/coach");
  const pending = pendingDraft(msgs);
  // The answer runs in waitUntil, so leaving the page (which drops the request) doesn't stop it: the reply is
  // saved and shows when you come back (coachPage shows the typing dots and checks /coach/reply meanwhile).
  const work = plan
    ? answer(ctx, { q, cid, photo, plan, msgs, pending, today })
    : dailyReply(ctx, { q, cid, photo, msgs, pending, today });
  if (ctx.exec?.waitUntil)
    ctx.exec.waitUntil(work.catch((e: any) => report(ctx.env, "Answering in the coach chat", e)));
  await work;
  return json
    ? Response.json(replyJson(msgs[msgs.length - 1], msgs, base, today), { headers: { "cache-control": "no-store" } })
    : redirect(base + "/coach");
}

// The line under a photo the backup AI read (Claude, with the rider's key, was unavailable), or "".
const photoNote = (env: any, via: string) =>
  hasClaude(env) && via === "workers-ai"
    ? `Read by ${stepName({ ai: via, model: visionModel(env) })} (Claude Haiku was unavailable)`
    : "";

// Saves the chat with the coach's answer, keeping what was written meanwhile on another device. Cleared while the coach was
// typing: the old chat doesn't come back.
const saveAnswer = (env: Env, msgs: any[], cid: string) =>
  updateRecord<any[]>(env, CHAT_KEY, (now) => {
    const asked = msgs.at(-2);
    if (!now?.some((m) => m.role === "user" && m.cid === cid && m.at === asked?.at)) return undefined;
    const reply = msgs.at(-1),
      updates = new Map(
        (reply.updates || []).map((id: string) => [id, msgs.find((m) => m.role === "model" && m.cid === id)?.draft]),
      );
    const latest = now.map((m) => {
      const draft: any = m.role === "model" && updates.get(m.cid);
      return draft && m.draft?.status === "pending" && m.draft.workoutId === draft.workoutId ? { ...m, draft } : m;
    });
    return [...latest, reply].sort((a, b) => String(a.at || "").localeCompare(String(b.at || ""))).slice(-20);
  });

// Works out the coach's answer to the message just saved (the last of msgs) and saves it.
async function answer(ctx: any, { q, cid, photo, plan, msgs, pending, today }: any) {
  const { env, owner, athlete } = ctx;
  const nightBefore = JSON.stringify(plan.night ?? null);
  const reply = (fields: any) =>
    msgs.push({
      role: "model",
      ...fields,
      ...(fields.text ? { text: plainDates(fields.text) } : {}),
      ...(cid ? { cid } : {}),
      at: new Date().toISOString(),
    });
  let planChanged = false;

  if (photo) {
    // A new photo: an older preview still waiting is dropped.
    if (pending) pending.draft.status = "cancelled";
    try {
      const { via, ...d } = await readPhoto(env, photo, q, today, athlete?.ftp);
      if (d.error) reply({ text: d.error, ...(pending ? { updates: [pending.cid] } : {}) });
      else
        reply({
          text: draftReply(d, today),
          draft: withThr(d, thrOn(ctx.thr, plan, d.date || today)),
          ...(photoNote(env, via) ? { via, viaNote: photoNote(env, via) } : {}),
          ...(pending ? { updates: [pending.cid] } : {}),
        });
    } catch (e: any) {
      await report(env, "Reading a photo", e);
      if (pending) pending.draft.status = "pending";
      reply({ text: `${aiTrouble(e)}. Nothing was saved.`, error: true });
    }
  } else if (pending && (isNo(q) || (isYes(q) && !pending.draft.question))) {
    // "yes" saves the preview waiting above, "no" drops it.
    if (isNo(q)) {
      pending.draft.status = "cancelled";
      reply({ text: "OK, I won't save it.", updates: [pending.cid] });
    } else {
      const res = await saveDraftSafe(ctx, plan, pending.draft, pending.draft.date, today);
      if (res.error) reply({ text: res.error, error: true });
      else {
        Object.assign(pending.draft, { status: "saved", savedText: res.text });
        planChanged = !!res.planChanged;
        reply({ text: res.text, updates: [pending.cid] });
      }
    }
  } else {
    // While a preview waits, a message about it ("make it Friday", "the last block is 10 min") changes it.
    let revised = null;
    if (pending)
      revised = await reviseDraft(env, pending.draft, q, today).catch(
        (e: any) => (console.log("photo revise failed:", String(e?.message || e)), null),
      );
    if (revised && !revised.error) {
      const { via, ...d } = revised;
      pending.draft.status = "replaced";
      reply({
        text: draftReply(d, today),
        draft: withThr(d, thrOn(ctx.thr, plan, d.date || today)),
        updates: [pending.cid],
      });
    } else if (revised?.error) {
      reply({ text: revised.error });
    } else {
      let out,
        failed = false,
        brain: any = null;
      try {
        // The last 8 messages: enough for a conversation, and a smaller prompt answers faster.
        // What else is on the calendar, so "remove the 8x1 on Saturday" finds that one, not the plan's workout.
        const calendar = owner
          ? await otherEvents(owner.cred, plan, today).catch(
              (e: any) => (console.log("coach: calendar read failed:", String(e?.message || e)), null),
            )
          : null;
        brain = await loadBrain(env).catch(() => null);
        const [kit, own, garmin] = await Promise.all([
          loadKit(env),
          loadOwn(env),
          usesGarmin(owner) ? getSnapshot(env, today) : null,
        ]);
        out = await chat(
          env,
          plan,
          today,
          athlete,
          msgs.slice(-8).map((m: any) => ({ role: m.role, text: historyText(m), at: m.at })),
          {
            calendar,
            mcp: owner ? { cred: owner.cred, env } : null,
            garmin,
            brain,
            gym: { kit: kit || plan.gymAuto?.kit || null, own },
          },
        );
      } catch (e: any) {
        await report(env, "Answering in the coach chat", e);
        out = { reply: `${aiTrouble(e)}. Your plan is unchanged.`, changes: [] };
        failed = true;
      }
      // A workout the coach built waits as a preview card; an older preview still waiting is replaced by it.
      const draft = out.draft ? withThr(out.draft, thrOn(ctx.thr, plan, out.draft.date || today)) : null;
      if (draft && pending) pending.draft.status = "replaced";
      // Facts the coach remembered or forgot (remember / forget tools): the profile is saved, the plan untouched.
      if (out.remembered?.length && brain) {
        await saveBrain(env, brain).catch((e: any) =>
          console.log("coach: profile save failed:", String(e?.message || e)),
        );
        if (/^Sorry, I (don't|couldn't)/.test(out.reply || "")) out.reply = "Got it, I'll keep that in mind.";
      }
      const choices = out.choices?.map((d: any) => withThr(d, thrOn(ctx.thr, plan, d.date)));
      if (choices?.length && pending) pending.draft.status = "replaced";
      reply({
        text: choices?.length
          ? out.said || choiceReply(choices, today)
          : draft
            ? [out.changes.length ? out.reply : "", draftReply(draft, today)].filter(Boolean).join(" ")
            : out.reply,
        changes: out.changes,
        ...(out.remembered?.length ? { remembered: out.remembered } : {}),
        ...(choices?.length ? { choices } : draft ? { draft } : {}),
        ...((draft || choices?.length) && pending ? { updates: [pending.cid] } : {}),
        ...(out.via ? { via: out.via } : {}),
        ...(out.first ? { viaNote: viaNote(out) } : {}),
        ...(failed ? { error: true } : {}),
      });
      if (out.changes.length) {
        logChanges(
          plan,
          out.changes.map((text: string) => ({ date: today, kind: "coach", text: "Coach: " + text })),
          today,
        );
        if (owner) await syncPlan(owner.cred, plan, today).catch((e) => calendarFailed(env, e));
        planChanged = true;
      }
    }
  }
  if (planChanged) await savePlan(env, plan);
  // The coach left last night out (or counted it again): readiness and today's ride are worked out again.
  if (planChanged && owner && JSON.stringify(plan.night ?? null) !== nightBefore)
    await runDaily(env, owner, today, { force: true, athlete, budgetMs: RUN_BUDGET_MS }).catch((e: any) =>
      report(env, "Updating a plan for today", e),
    );
  await saveAnswer(env, msgs, cid);
}

// The answer for a rider on daily suggestions (no plan): today's pick can change, facts can be remembered.
async function dailyReply(ctx: any, { q, cid, photo, msgs, pending, today }: any) {
  const { env, owner, athlete } = ctx;
  const reply = (fields: any) =>
    msgs.push({
      role: "model",
      ...fields,
      ...(fields.text ? { text: plainDates(fields.text) } : {}),
      ...(cid ? { cid } : {}),
      at: new Date().toISOString(),
    });
  if (photo || !owner)
    reply({
      text: photo
        ? "Workout photos need a plan for now. Tell me in words what you'd like to do today instead."
        : "The coach isn't available right now.",
    });
  else if (pending && isNo(q)) {
    pending.draft.status = "cancelled";
    reply({ text: "OK, I won't save it.", updates: [pending.cid] });
  } else if (pending && isYes(q)) {
    const res = await saveDraftSafe(ctx, null, pending.draft, pending.draft.date, today);
    if (!res.error) Object.assign(pending.draft, { status: "saved", savedText: res.text });
    reply(res.error ? { text: res.error, error: true } : { text: res.text, updates: [pending.cid] });
  } else {
    try {
      const [state, brain, inputs, kit, own] = await Promise.all([
        loadSuggest(env),
        loadBrain(env),
        suggestInputs(env, owner, today),
        loadKit(env),
        loadOwn(env),
      ]);
      const gym = { kit, own };
      const had = state.picks[today];
      const pick = suggestToday(state, inputs.recent, inputs.ready, inputs.checkin, today);
      const context = dailyContext(
        state,
        pick,
        inputs.recent,
        inputs.acts,
        inputs.ready,
        athlete,
        brain,
        today,
        gym,
        state.prefs ? gymToday(state.prefs, pick, inputs.recent, inputs.ready, inputs.checkin, today)?.id : null,
        inputs.checkin,
      );
      const out = await dailyAnswer(
        env,
        state,
        brain,
        msgs.slice(-8).map((m: any) => ({ role: m.role, text: historyText(m) })),
        context,
        today,
        gym,
      );
      const choices = out.choices.map((d) => withThr(d, ctx.thr));
      if ((out.draft || choices.length) && pending) pending.draft.status = "replaced";
      // A new pick that was already on the calendar goes there in its place.
      if (out.changes.length && state.picks[today]?.sent && ctx.sendDaily)
        await ctx.sendDaily(state.picks[today], today).catch(() => (state.picks[today].sent = false));
      if (out.changes.length || state.picks[today] !== had) await saveSuggest(env, state, today);
      if (out.remembered.length) await saveBrain(env, brain);
      reply({
        text: choices.length
          ? choiceReply(choices, today)
          : out.draft
            ? [out.changes.length ? out.reply : "", draftReply(out.draft, today)].filter(Boolean).join(" ")
            : out.reply,
        changes: out.changes,
        ...(choices.length ? { choices } : out.draft ? { draft: out.draft } : {}),
        ...((out.draft || choices.length) && pending ? { updates: [pending.cid] } : {}),
        ...(out.remembered.length ? { remembered: out.remembered } : {}),
        via: out.via,
      });
    } catch (e: any) {
      await report(env, "Answering in the coach chat", e);
      reply({ text: `${aiTrouble(e)}. Nothing changed.`, error: true });
    }
  }
  await saveAnswer(env, msgs, cid);
}

export const CHOICE_MISSING = "That workout option is no longer available. Ask the coach for new options.";

/** Turn one offered workout into the same preview used for a built workout. */
export async function chooseWorkout(
  { env }: { env: Env },
  cid: string,
  action: "choose" | "options",
  pick: string,
  today: string,
) {
  if (!cid || !pick) return null;
  const saved = await updateRecord<any[]>(env, CHAT_KEY, (msgs) => {
    const m = msgs?.find((x) => x.role === "model" && x.cid === cid);
    const option = m?.choices?.find((d: any) => d.workoutId === pick);
    if (!option) return undefined;
    if (m.draft && m.draft.workoutId !== pick) return undefined;
    if (action === "options") {
      if (!m.draft) return msgs!;
      if (m.draft.status !== "pending" || m.choices.length < 2) return undefined;
      return msgs!.map((x) => (x === m ? { ...x, draft: undefined, text: choiceReply(m.choices, today) } : x));
    }
    if (m.draft) return msgs!;
    const draft = { ...option, date: option.date < today ? today : option.date };
    return msgs!.map((x) => (x === m ? { ...x, draft, text: draftReply(draft, today) } : x));
  });
  return saved?.find((m) => m.role === "model" && m.cid === cid) || null;
}

// Saving can fail on Intervals.icu's side: say so instead of failing the whole answer.
async function saveDraftSafe(ctx: any, plan: any, draft: any, date: string, today: any): Promise<any> {
  try {
    return await saveDraft(ctx, plan, draft, date, today);
  } catch (e: any) {
    await report(ctx.env, "Saving a photographed workout", e);
    return {
      error: `Couldn't save it to Intervals.icu just now (${String(e?.message || e).slice(0, 100)}). Try again in a minute.`,
    };
  }
}

// Save / Cancel on a preview card. Answers with the updated card (JSON) or goes back to the chat.
async function draftAction(ctx: any, form: any, pact: string, today: string, json: boolean) {
  const { base } = ctx,
    did = String(form.get("did") || "");
  const { draft, error, back } = await settleDraft(
    ctx,
    did,
    pact,
    form.get("date"),
    today,
    String(form.get("pick") || ""),
  );
  if (!json) return redirect(base + "/coach");
  return draft
    ? Response.json(
        { card: draftCard(base, draft, did, today, error, back) },
        { headers: { "cache-control": "no-store" } },
      )
    : Response.json({ error: CHOICE_MISSING }, { status: 409 });
}
/** Saves the preview for that day, or drops it: the preview as it is then, and why it wasn't saved. */
export async function settleDraft(
  ctx: any,
  did: string,
  pact: string,
  day: unknown,
  today: string,
  pick = "",
): Promise<{ draft: any; error: string; back?: boolean }> {
  const { env } = ctx;
  const msgs = (await env.USERS.get(CHAT_KEY, "json")) || [];
  const m = msgs.find((x: any) => x.role === "model" && x.cid === did && x.draft);
  const back = m?.choices?.length > 1;
  if (!m || (back && m.draft.workoutId !== pick)) return { draft: null, error: "" };
  let error = "";
  if (m.draft.status === "pending") {
    if (pact === "cancel") m.draft.status = "cancelled";
    else if (m.draft.question) error = "Answer the question first, then save.";
    else {
      const plan = await loadPlan(env);
      const date = String(day || m.draft.date);
      const res = await saveDraftSafe(ctx, plan, m.draft, date, today);
      if (res.error) error = res.error;
      else {
        Object.assign(m.draft, { status: "saved", date, savedText: res.text });
        if (res.planChanged) await savePlan(env, plan!);
      }
    }
    // Only this card: the chat may have gone on while it was being saved.
    await updateRecord<any[]>(env, CHAT_KEY, (now) =>
      now?.map((x) =>
        x.role === "model" && x.cid === did && x.draft?.workoutId === m.draft.workoutId && x.draft
          ? { ...x, draft: m.draft }
          : x,
      ),
    );
  }
  return { draft: m.draft, error, back };
}

// A coach answer for the page: its text and notes, a preview card when it carries one, and new versions of the
// cards it changed (a preview saved or replaced by this answer).
function replyJson(m: any, msgs: any, base: string, today: string) {
  const card = (x: any) => draftCard(base, x.draft, x.cid || "", today, "", x.choices?.length > 1);
  const updates = (m.updates || [])
    .map((id: any) => msgs.find((x: any) => x.role === "model" && x.cid === id && x.draft))
    .filter(Boolean)
    .map((x: any) => ({ id: x.cid, html: card(x) }));
  const html = m.draft
    ? card(m)
    : m.choices?.length
      ? render(<WorkoutChoices base={base} choices={m.choices} cid={m.cid} />)
      : "";
  return {
    reply: m.text,
    html: m.text ? mdHtml(m.text) : null,
    changes: m.changes || [],
    via: m.via || null,
    viaNote: noteOf(m) || null,
    memNote: memNote(m) || null,
    ...(m.error ? { error: true } : {}),
    ...(html ? { card: html } : {}),
    ...(updates.length ? { updates } : {}),
  };
}

// GET /coach/reply?cid=…: the answer to that message once it's saved, else { pending: true }.
export async function coachReply({ env, base }: any, cid: any, today: any) {
  const msgs = (await env.USERS.get(CHAT_KEY, "json")) || [];
  const m = cid && msgs.find((x: any) => x.role === "model" && x.cid === cid);
  return Response.json(m ? replyJson(m, msgs, base, today) : { pending: true }, {
    headers: { "cache-control": "no-store" },
  });
}
