// The session builder's script (buildPage in gympages.tsx): the exercise list with its steppers, the picker, and the
// running total. Plain JS for the page. The session is one object, `d`, sent whole on Save and checked again by the
// server (cleanOwn in gym.ts).
export const BUILD_JS = String.raw`
(function () {
  var data = JSON.parse(document.getElementById("b-data").textContent),
    d = data.def,
    X = data.ex,
    $ = function (i) {
      return document.getElementById(i);
    },
    list = $("b-list"),
    err = $("b-err"),
    pick = $("b-pick");
  function el(t, c, x) {
    var e = document.createElement(t);
    if (c) e.className = c;
    if (x != null) e.textContent = x;
    return e;
  }
  function hold(o) {
    return o.id ? !!X[o.id][2] : !!o.hold;
  }
  function side(o) {
    return o.id ? !!X[o.id][1] : !!o.side;
  }
  function secs(n) {
    return n < 60 || n % 60
      ? n > 90
        ? Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0") + " min"
        : n + " s"
      : n / 60 + " min";
  }
  function dose(o) {
    return (
      o.sets +
      " × " +
      (hold(o) ? secs(o.reps) : o.reps) +
      (side(o) ? " each side" : "") +
      (o.rest ? " · rest " + secs(o.rest) : "")
    );
  }
  function total() {
    var s = 0,
      warm = 0;
    d.own.forEach(function (o) {
      var x = o.id && X[o.id],
        r = x ? x[3] : 3;
      if (r > 1 && r < 2) r = 3;
      s += o.sets * ((hold(o) ? o.reps : o.reps * r) * (side(o) ? 2 : 1) + o.rest) + 15;
      if (x && x[4]) warm = 5;
    });
    $("b-sum").textContent = d.own.length
      ? "about " + (Math.round(s / 60) + (d.kind === "strength" ? warm : 0)) + " min"
      : "";
  }
  function step(row, o, key, label, by, lo, hi, show) {
    var w = el("div", "b-step"),
      t = el("span", "", label),
      a = el("button", "", "−"),
      v = el("output", "", ""),
      b = el("button", "", "+");
    a.type = b.type = "button";
    function draw() {
      t.textContent = typeof label === "function" ? label() : label;
      v.textContent = show ? show(o[key]) : o[key];
      a.setAttribute("aria-label", "Less: " + t.textContent);
      b.setAttribute("aria-label", "More: " + t.textContent);
    }
    function go(k) {
      var n = by();
      o[key] = Math.max(
        lo(),
        Math.min(hi(), k > 0 ? (Math.floor(o[key] / n) + 1) * n : (Math.ceil(o[key] / n) - 1) * n),
      );
      draw();
      row.sum();
    }
    a.onclick = function () {
      go(-1);
    };
    b.onclick = function () {
      go(1);
    };
    w.append(t, a, v, b);
    w.draw = draw;
    draw();
    return w;
  }
  function k(n) {
    return function () {
      return n;
    };
  }
  function text(ph, val, max, set, label) {
    var i = el("input");
    i.type = "text";
    i.maxLength = max;
    i.placeholder = ph;
    i.value = val || "";
    i.setAttribute("aria-label", label);
    i.autocomplete = "off";
    i.oninput = function () {
      set(i.value);
    };
    return i;
  }
  function make(o, open) {
    var r = el("details", "b-item"),
      s = el("summary"),
      pic,
      w = el("span"),
      b = el("b"),
      sm = el("small"),
      box = el("div", "b-edit"),
      reps;
    if (o.id) {
      pic = el("canvas");
      pic.setAttribute("data-still", o.id);
      pic.setAttribute("aria-hidden", "true");
    } else {
      pic = el("i", "nostill");
      pic.setAttribute("aria-hidden", "true");
    }
    r.sum = function () {
      var n = o.id ? X[o.id][0] : o.n || "Your exercise";
      b.textContent = n;
      sm.textContent = dose(o) + (o.note ? " · " + o.note : "");
      if (!o.id) pic.textContent = (o.n || "?").charAt(0).toUpperCase();
      total();
    };
    w.append(b, sm);
    s.append(pic, w);
    r.append(s, box);
    if (!o.id)
      box.append(
        text(
          "Exercise name",
          o.n,
          60,
          function (v) {
            o.n = v;
            r.sum();
          },
          "Exercise name",
        ),
      );
    box.append(step(r, o, "sets", "Sets", k(1), k(1), k(10)));
    reps = step(
      r,
      o,
      "reps",
      function () {
        return hold(o) ? "Hold" : "Reps";
      },
      function () {
        return hold(o) ? 5 : 1;
      },
      function () {
        return hold(o) ? 5 : 1;
      },
      function () {
        return hold(o) ? 600 : 100;
      },
      function (v) {
        return hold(o) ? secs(v) : v;
      },
    );
    box.append(
      reps,
      step(r, o, "rest", "Rest", k(15), k(0), k(600), function (v) {
        return v ? secs(v) : "none";
      }),
    );
    if (!o.id) {
      var c = el("div", "b-opts");
      [
        ["hold", "Held for time"],
        ["side", "Each side"],
      ].forEach(function (p) {
        var l = el("label", "chk", ""),
          i = el("input");
        i.type = "checkbox";
        i.checked = !!o[p[0]];
        i.onchange = function () {
          o[p[0]] = i.checked;
          if (p[0] === "hold") o.reps = i.checked ? 30 : 10;
          reps.draw();
          r.sum();
        };
        l.append(i, p[1]);
        c.append(l);
      });
      box.append(c);
    }
    box.append(
      text(
        d.kind === "physio" ? "Note, in your physio's words" : "Note, like 20 kg",
        o.note,
        140,
        function (v) {
          o.note = v;
          r.sum();
        },
        "Note",
      ),
    );
    var f = el("div", "b-foot");
    [
      [
        "Up",
        function () {
          move(-1);
        },
      ],
      [
        "Down",
        function () {
          move(1);
        },
      ],
      [
        "Remove",
        function () {
          d.own.splice(d.own.indexOf(o), 1);
          r.remove();
          total();
          empty();
        },
      ],
    ].forEach(function (p) {
      var x = el("button", "ghost small", p[0]);
      x.type = "button";
      x.onclick = p[1];
      f.append(x);
    });
    function move(by) {
      var i = d.own.indexOf(o),
        j = i + by;
      if (j < 0 || j >= d.own.length) return;
      d.own.splice(i, 1);
      d.own.splice(j, 0, o);
      by < 0 ? list.insertBefore(r, r.previousElementSibling) : list.insertBefore(r.nextElementSibling, r);
    }
    box.append(f);
    r.open = !!open;
    r.sum();
    return r;
  }
  function empty() {
    var e = $("b-empty");
    if (!d.own.length && !e) {
      e = el("p", "note", "Nothing here yet. Add from the library, or type your own.");
      e.id = "b-empty";
      list.append(e);
    } else if (d.own.length && e) e.remove();
  }
  function add(o, open) {
    if (d.own.length >= 20) {
      say("A session holds up to 20 exercises.");
      return null;
    }
    d.own.push(o);
    var r = make(o, open);
    list.append(r);
    empty();
    document.dispatchEvent(new Event("wn:stills"));
    return r;
  }
  function say(t) {
    err.textContent = t;
    err.hidden = !t;
    if (t) err.scrollIntoView({ block: "center" });
  }
  d.own.forEach(function (o) {
    list.append(make(o));
  });
  empty();
  total();
  $("b-add").onclick = function () {
    pick.showModal();
    document.dispatchEvent(new Event("wn:stills"));
  };
  $("b-done").onclick = function () {
    pick.close();
  };
  pick.addEventListener("click", function (e) {
    if (e.target === pick) return pick.close();
    var b = e.target.closest("[data-x]");
    if (!b) return;
    var id = b.getAttribute("data-x"),
      x = X[id],
      m = x[5];
    if (d.own.length >= 20) {
      pick.close();
      say("A session holds up to 20 exercises.");
      return;
    }
    add({ id: id, sets: m ? 2 : 3, reps: x[2] ? (m ? 45 : 30) : m ? 8 : 10, rest: m ? 10 : x[2] ? 30 : 60 });
    b.classList.add("in");
    b.querySelector("em").textContent = "Added";
  });
  pick.addEventListener("close", function () {
    pick.querySelectorAll(".in").forEach(function (b) {
      b.classList.remove("in");
      b.querySelector("em").textContent = "Add";
    });
  });
  $("b-type").onclick = function () {
    var r = add({ n: "", sets: 3, reps: 10, rest: d.kind === "strength" ? 60 : 30 }, true);
    if (r) r.querySelector("input").focus();
  };
  $("b-q").oninput = function () {
    var ws = this.value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/\s+/).filter(Boolean),
      n = 0;
    pick.querySelectorAll("section").forEach(function (s) {
      var k = 0;
      s.querySelectorAll("[data-x]").forEach(function (b) {
        var q = b.getAttribute("data-q"),
          ok = ws.every(function (w) {
            return q.indexOf(w) >= 0;
          });
        b.hidden = !ok;
        if (ok) k++;
      });
      s.hidden = !k;
      n += k;
    });
    $("b-none").hidden = n > 0;
  };
  document.querySelectorAll("[data-kind]").forEach(function (b) {
    b.onclick = function () {
      d.kind = b.getAttribute("data-kind");
      document.querySelectorAll("[data-kind]").forEach(function (o) {
        var on = String(o === b);
        o.setAttribute("aria-pressed", on);
        o.setAttribute("aria-checked", on);
      });
      $("b-physio").hidden = d.kind !== "physio";
      total();
    };
  });
  $("b-form").addEventListener("input", function () {
    if (!err.hidden) say("");
  });
  $("b-form").addEventListener("submit", function (e) {
    d.n = $("b-n").value.trim();
    d.about = $("b-about").value.trim();
    var bad = !d.n
      ? "Give your session a name."
      : !d.own.length
        ? "Add at least one exercise."
        : d.own.some(function (o) {
              return !o.id && !(o.n || "").trim();
            })
          ? "One of your exercises has no name yet."
          : "";
    if (bad) {
      e.preventDefault();
      say(bad);
      return;
    }
    $("b-def").value = JSON.stringify(d);
  });
})();
`;
