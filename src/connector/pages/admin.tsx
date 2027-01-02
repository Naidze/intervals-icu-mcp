// /admin: list and remove members.

import { APP_NAME } from "../../config.js";
import { garminTokenKey } from "../../garmin/api.js";
import { timingSafeEqual } from "../../util.js";
import { page } from "../../pages/layout.js";
import type { Env } from "../../types.js";

// Browser page for admins. The page itself is public and holds no data;
// it calls /admin/* with the token typed in, which is kept only in memory.
const adminJs = (base: string) => `
(function () {
  var B = ${JSON.stringify(base)},
    tok = "",
    list = document.getElementById("list"),
    msg = document.getElementById("msg"),
    panel = document.getElementById("panel");
  function say(t) {
    msg.textContent = t;
    msg.hidden = !t;
  }
  function call(path, method) {
    return fetch(B + path, { method: method || "GET", headers: { Authorization: "Bearer " + tok } });
  }
  function render(users) {
    list.innerHTML = "";
    if (!users.length) {
      var e = document.createElement("li");
      e.textContent = "No members yet.";
      list.appendChild(e);
      return;
    }
    users.sort(function (a, b) {
      return String(a.name).localeCompare(String(b.name));
    });
    users.forEach(function (u) {
      var li = document.createElement("li"),
        who = document.createElement("div"),
        n = document.createElement("b"),
        s = document.createElement("span"),
        b = document.createElement("button");
      who.className = "who";
      n.textContent = u.name;
      s.textContent =
        u.athleteId +
        " · joined " +
        String(u.created || "").slice(0, 10) +
        (u.oauth ? " · Intervals.icu connected" : " · old API key, not signed in with Intervals.icu yet") +
        (u.garmin ? " · Garmin connected" : "");
      who.appendChild(n);
      who.appendChild(s);
      b.type = "button";
      b.className = "danger";
      b.textContent = "Remove";
      b.addEventListener("click", function () {
        if (b.dataset.armed !== "1") {
          b.dataset.armed = "1";
          b.textContent = "Tap again to remove";
          return;
        }
        b.disabled = true;
        call("/admin/users/" + encodeURIComponent(u.athleteId), "DELETE")
          .then(function (r) {
            if (!r.ok) throw 0;
            li.remove();
            if (!list.children.length) render([]);
          })
          .catch(function () {
            b.disabled = false;
            say("Could not remove " + u.name + ".");
          });
      });
      li.appendChild(who);
      li.appendChild(b);
      list.appendChild(li);
    });
  }
  document.getElementById("auth").addEventListener("submit", function (e) {
    e.preventDefault();
    tok = document.getElementById("tok").value.trim();
    say("");
    call("/admin/users")
      .then(function (r) {
        if (r.status === 404) throw new Error("That admin token isn't right.");
        if (!r.ok) throw new Error("Something went wrong.");
        return r.json();
      })
      .then(function (users) {
        render(users);
        panel.hidden = false;
      })
      .catch(function (err) {
        panel.hidden = true;
        say(err.message);
      });
  });
})();
`;
export const adminPage = (base: string) =>
  page(
    "Admin · " + APP_NAME,
    <>
      <h1>Admin</h1>
      <p>See who has joined and remove members. Removing someone applies immediately.</p>
      <div class="card">
        <form id="auth">
          <label for="tok">Admin token</label>
          <input id="tok" type="password" autocomplete="off" required />
          <button type="submit">Open</button>
        </form>
        <p class="err" id="msg" hidden></p>
      </div>
      <div id="panel" hidden>
        <h2 class="sec">Members</h2>
        <div class="card">
          <ul class="users" id="list"></ul>
        </div>
      </div>
    </>,
    { script: adminJs(base) },
  );

export async function handleAdmin(request: Request, env: Env, path: string) {
  const auth = request.headers.get("authorization") || "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!env.ADMIN_TOKEN || !env.USERS || !timingSafeEqual(given, env.ADMIN_TOKEN)) {
    return new Response("Not found", { status: 404 });
  }
  if (path === "/admin/users" && request.method === "GET") {
    const users = [];
    let cursor: string | undefined;
    do {
      const page = await env.USERS.list({ prefix: "athlete:", cursor });
      for (const k of page.keys) {
        const hash = await env.USERS.get(k.name);
        const rec = hash ? await env.USERS.get<any>("user:" + hash, "json") : null;
        if (rec)
          users.push({
            athleteId: rec.athleteId,
            name: rec.name,
            created: rec.created,
            garmin: !!rec.garminKey,
            oauth: !!rec.accessToken,
          });
      }
      cursor = page.list_complete ? undefined : (page as any).cursor;
    } while (cursor);
    return Response.json(users);
  }
  const m = path.match(/^\/admin\/users\/([^/]+)$/);
  if (m && request.method === "DELETE") {
    const athleteId = decodeURIComponent(m[1]);
    const hash = await env.USERS.get("athlete:" + athleteId);
    if (!hash) return Response.json({ removed: false }, { status: 404 });
    await env.USERS.delete("user:" + hash);
    await env.USERS.delete("athlete:" + athleteId);
    await env.USERS.delete(garminTokenKey(athleteId));
    return Response.json({ removed: true, athleteId });
  }
  return new Response("Not found", { status: 404 });
}
