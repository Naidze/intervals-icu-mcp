// Portfolio demo: the pages are static snapshots, so forms can't post. Show a note instead, and give the
// Coach chat canned answers (worked out when the snapshot was made) so it still types and replies. A photo sent
// in the chat gets a canned workout preview, whose Save and Cancel work on the page only. The camera button doesn't
// open the camera or the file picker: it sends a sample whiteboard photo straight away, first a ride (whiteboard.jpg),
// then a strength session (whiteboard-strength.jpg).
(function () {
  var D = window.DEMO || {};
  var NOTES = [
    [
      /\/settings\/(garmin|claude)$/,
      "In the real app this connects, replaces or removes your own key. It's stored encrypted.",
    ],
    [/\/settings\/delete$/, "In the real app this deletes your plan, coach chat and check-ins."],
    [/\/logout$/, "In the real app this signs you out."],
    [/\/settings/, "In the real app this is saved straight away."],
    [
      /\/learn$/,
      "In the real app this ticks the lesson off and opens the next one, or turns the lessons on Today on and off.",
    ],
    [
      /\/profile$/,
      "In the real app this puts rides for your weak spot in the plan, about one key ride a month, and you can take them out again.",
    ],
    [
      /\/about-you$/,
      "In the real app this updates what the coach knows about you, which it reads before every answer and note.",
    ],
    [
      /\/suggest\/setup$/,
      "In the real app this saves your sports, days and level, and picks today's workout from them.",
    ],
    [/\/suggest$/, "In the real app this sends today's workout to your Intervals.icu calendar or picks another one."],
    [/\/thresholds$/, "In the real app this updates your FTP and threshold heart rate in Intervals.icu."],
    [
      /\/coach$/,
      "The demo coach answers the suggested questions and turns any photo into a sample workout. The real one answers anything, reads your actual whiteboard and can change your plan.",
    ],
    [/\/checkin$/, "Check-in noted. In the real app this updates today's readiness and can ease or swap today's ride."],
    [/\/rpe$/, "Thanks! In the real app your effort rating tunes the next hard session."],
    [/\/tip$/, "In the real app this hides the suggestion for today."],
    [
      /\/refresh$/,
      "In the real app this pulls the latest sleep and HRV from Intervals.icu and Garmin, then re-plans today.",
    ],
    [
      /\/day\/|\/plan\/put$/,
      "In the real app this moves, swaps or skips the ride and updates your Intervals.icu calendar.",
    ],
    [
      /\/plan\/whatif$/,
      "In the real app this fits your plan around the change and updates your Intervals.icu calendar, and you can undo it.",
    ],
    [/\/plan\/(week|thisweek)$/, "In the real app this re-plans the rest of your plan around the new week."],
    [
      /\/calendar$/,
      "In the real app this moves, changes or deletes the workout on your Intervals.icu calendar, and so on your watch or trainer.",
    ],
    [/\/plan$/, "In the real app this builds a new periodised plan for your goal and sends it to Intervals.icu."],
    [
      /\/plan\/strength$/,
      "In the real app this puts strength and mobility sessions in the whole plan, fitted to your equipment and phase.",
    ],
    [/\/plan\/(sync|end|daily)$/, "In the real app this changes the plan and your Intervals.icu calendar."],
    [
      /\/workouts\/kit$/,
      "In the real app this keeps your equipment, and every session swaps in exercises you can do with it.",
    ],
    [/\/workouts\/build/, "In the real app this saves the session to your own ones, ready to follow or put on a day."],
    [
      /\/workouts\/session\/[^/]+\/put$/,
      "In the real app this puts the session on that day of your plan and on your Intervals.icu calendar.",
    ],
    [
      /\/workouts\/session\/[^/]+\/(delete|record)$/,
      "In the real app this deletes the session, or adds it to Intervals.icu with its sets.",
    ],
    [/\/workouts(\/exercises)?$/, "In the real app this searches the library."],
    [
      /\/send$/,
      "In the real app this puts the workout on your Intervals.icu calendar, which syncs to Zwift or Garmin.",
    ],
  ];
  var timer;
  function toast(text) {
    var t = document.querySelector(".demo-toast");
    if (!t) {
      t = document.createElement("div");
      t.className = "demo-toast";
      t.setAttribute("role", "status");
      document.body.appendChild(t);
    }
    t.textContent = text + " (Demo: nothing is saved.)";
    t.classList.add("on");
    clearTimeout(timer);
    timer = setTimeout(function () {
      t.classList.remove("on");
    }, 4200);
  }
  function noteFor(action) {
    var path = new URL(action, location.href).pathname.replace(/\/$/, "");
    for (var i = 0; i < NOTES.length; i++) if (NOTES[i][0].test(path)) return NOTES[i][1];
    return "This would change your plan in the real app.";
  }
  // Capture phase: before the app's own handlers mark the form busy.
  document.addEventListener(
    "submit",
    function (e) {
      var f = e.target;
      if (
        f.id === "ask" ||
        f.classList.contains("sugg") ||
        f.classList.contains("clearchat") ||
        f.classList.contains("psave")
      ) {
        if (e.submitter && e.submitter.name === "clear") {
          e.preventDefault();
          e.stopImmediatePropagation();
          toast("Chat cleared.");
          document.querySelectorAll("#chat .msg").forEach(function (m) {
            m.remove();
          });
          f.remove();
        }
        return; // the chat's own script sends it; fetch below answers
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      toast(noteFor(f.getAttribute("action") || location.pathname));
    },
    true,
  );
  // Today's tabs: the ride is still to come on the main Today, so "After" opens the same day at 19:30 (evening/), and
  // the other tabs there go back.
  document.addEventListener(
    "change",
    function (e) {
      var v = e.target.name === "moment" && e.target.value;
      if (!v || D.daily || (v === "after") === !!D.evening) return;
      e.stopImmediatePropagation();
      document.getElementById(D.evening ? "v-after" : "v-morning").checked = true;
      location.href = v === "after" ? D.main + "/evening/" : D.main + "/" + (v === "before" ? "#before" : "");
    },
    true,
  );
  document.addEventListener("DOMContentLoaded", function () {
    var b = location.hash === "#before" && document.getElementById("v-before");
    if (b) b.checked = true;
  });
  // Season simulator: each chip has its page here, but other dates and hours are worked out by the real app.
  document.addEventListener(
    "change",
    function (e) {
      if (!e.target.form || e.target.form.id !== "simf") return;
      e.stopImmediatePropagation();
      toast("In the real app this works out race day again for the dates or hours you pick.");
    },
    true,
  );
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-demo-off]");
    if (a) {
      e.preventDefault();
      toast("That page is only in the real app.");
    }
  });
  // Settings: notifications are never turned on here, so the browser doesn't ask for permission.
  document.addEventListener(
    "click",
    function (e) {
      if (!e.target.closest || !e.target.closest("#push-b")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      toast(
        "In the real app this turns on notifications on this device: 13 kinds, from a workout reminder to a new best.",
      );
    },
    true,
  );
  // The switches there work, but there's nothing to save them to.
  document.addEventListener("click", function (e) {
    if (!e.target.closest || !e.target.closest("#push-all")) return;
    document.querySelectorAll("#push-k input[type=checkbox]").forEach(function (x) {
      x.checked = true;
    });
    toast("In the real app this is saved for all your devices.");
  });
  var realFetch = window.fetch;
  // Camera button: send the sample whiteboard photo through the chat's own photo path, no picker.
  var sending = false;
  document.addEventListener(
    "click",
    function (e) {
      var t = e.target.closest && e.target.closest(".pbtn, #photo");
      if (!t) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      var input = document.getElementById("photo"),
        q = document.getElementById("q");
      if (!input || sending || typeof DataTransfer !== "function") return;
      sending = true;
      realFetch(D.base + (D.board ? "/whiteboard-strength.jpg" : "/whiteboard.jpg"))
        .then(function (r) {
          return r.blob();
        })
        .then(function (b) {
          var dt = new DataTransfer();
          dt.items.add(new File([b], "whiteboard.jpg", { type: "image/jpeg" }));
          input.files = dt.files;
          if (q && !q.value.trim()) q.value = "for tomorrow";
          input.dispatchEvent(new Event("change"));
        })
        .catch(function () {
          toast("Couldn't load the sample photo.");
        })
        .then(function () {
          sending = false;
        });
    },
    true,
  );
  document.addEventListener(
    "keydown",
    function (e) {
      var t = e.target && e.target.closest && e.target.closest(".pbtn, #photo");
      if (t && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        t.click();
      }
    },
    true,
  );
  // The chat posts with fetch: answer from the canned replies.
  window.fetch = function (input, init) {
    var url = String(input && input.url ? input.url : input);
    // The athlete's look: kept in this browser only.
    if (/\/settings\/figure$/.test(url)) return Promise.resolve(new Response(null, { status: 204 }));
    // A strength session followed to the end: back to its page after the note.
    var gym = new URL(url, location.href).pathname.match(/^(.*\/workouts\/session\/[^/]+)\/done$/);
    if (gym) {
      toast(
        "In the real app this saves your sets and weights for next time and adds them to your Intervals.icu activity.",
      );
      return new Promise(function (res) {
        setTimeout(function () {
          res(new Response(JSON.stringify({ to: gym[1] + "/" }), { headers: { "content-type": "application/json" } }));
        }, 3200);
      });
    }
    if (/\/coach(\/reply)?(\?|$)/.test(new URL(url, location.href).pathname + "?")) {
      var b = init && init.body && init.body.get ? init.body : null;
      var q = b ? String(b.get("q") || "") : "";
      var r = (D.replies || {})[q],
        P = D.photo,
        C = D.drafts || {};
      // The preview cards: the photo's and those the coach builds (D.drafts), by id. pending = the one waiting.
      var cardOf = function (id) {
        return P && id === P.cid ? P : P && P.next && id === P.next.cid ? P.next : C[id];
      };
      var body;
      if (b && b.get("pact")) {
        // Save or Cancel on a preview card
        var c = cardOf(String(b.get("did") || "")) || {};
        body = { card: b.get("pact") === "save" ? c.saved : c.cancelled };
        if (D.pending === b.get("did")) D.pending = null;
      } else if (P && b && b.get("photo")) {
        // The ride first, then the strength session, and so on.
        var shot = D.board && P.next ? P.next : P;
        D.board = !D.board;
        body = { reply: shot.reply, changes: [], via: null, viaNote: shot.note, card: shot.card };
        D.pending = shot.cid;
      } else if (D.pending && /^\s*(y|yes|yep|yeah|ok|okay|sure|save( it)?|taip)\b[\s.!]*$/i.test(q)) {
        var s = cardOf(D.pending);
        body = { reply: s.savedText, changes: [], via: null, updates: [{ id: D.pending, html: s.saved }] };
        D.pending = null;
      } else if (D.pending && /^\s*(no|cancel|ne)\b[\s.!]*$/i.test(q)) {
        body = {
          reply: "OK, I won't save it.",
          changes: [],
          via: null,
          updates: [{ id: D.pending, html: cardOf(D.pending).cancelled }],
        };
        D.pending = null;
      } else if (r && r.draft && C[r.draft]) {
        body = { reply: r.reply, changes: [], via: null, card: C[r.draft].card };
        D.pending = r.draft;
      } else {
        body = r
          ? { reply: r.reply, changes: r.changes || [], memNote: r.memNote, via: null }
          : {
              reply:
                "In this demo I can only answer the suggested questions below" +
                (D.daily ? "" : ", or turn a photo into a sample workout") +
                ". The real coach (Claude Haiku with your own key, or the free AI models Gemma 4 and Llama 4 Scout) answers anything about your training" +
                (D.daily
                  ? " and can change today's workout for you."
                  : " and can move, swap or build rides and runs for you."),
              changes: [],
              via: null,
            };
      }
      return new Promise(function (res) {
        setTimeout(
          function () {
            res(new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } }));
          },
          (b && b.get("photo") ? 2200 : b && b.get("pact") ? 500 : 900) + Math.random() * 700,
        );
      });
    }
    return realFetch.apply(this, arguments);
  };
})();
