// Settings, Riders: removing someone who trains here asks first, and the owner types that rider's name (pasting is off).
// The server checks the name again (ridersAction in index.ts). Declining someone who only asked to join doesn't ask.

import type { Child } from "../../jsx.js";

// Capitals must match (the owner's choice); accents, extra spaces and a phone's curly quotes don't matter.
const FOLD_JS = String.raw`function (s) {
  return s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}`;
export const foldName = (s: string) =>
  s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

// What to type: the rider's name, or their athlete id when the name has characters many keyboards don't (it can't be pasted).
export const removeWord = (id: string, name: any) =>
  /^[\x20-\x7e]+$/.test(foldName(String(name || ""))) ? String(name).replace(/\s+/g, " ").trim() : id;
export const typedRight = (typed: any, id: string, name: any) =>
  foldName(String(typed || "")) === foldName(removeWord(id, name));

export const RemoveButton = ({ id, name }: { id: string; name: any }) => (
  <button
    class="small ghost"
    type="button"
    data-remove={id}
    data-name={name || id}
    data-word={removeWord(id, name)}
    aria-haspopup="dialog"
  >
    Remove
  </button>
);

export const RemoveDialog = ({ base }: { base: string }): Child => (
  <>
    <dialog id="rmask" aria-labelledby="rmask-h">
      <form method="post" action={`${base}/settings/riders`} autocomplete="off">
        <h2 id="rmask-h">
          Remove <span data-who></span>?
        </h2>
        <p class="note">
          This deletes their plan, chat, check-ins and backups here, and can't be undone. Workouts already on their
          Intervals.icu calendar stay.
        </p>
        <input type="hidden" name="action" value="remove" />
        <input type="hidden" name="id" />
        <label for="rmask-in">
          Type <b data-word></b> to confirm
        </label>
        <input
          id="rmask-in"
          name="typed"
          type="text"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck={false}
          aria-describedby="rmask-tip"
        />
        <p class="err" id="rmask-tip" role="status"></p>
        <div class="row">
          <button class="ghost" type="button" data-close>
            Cancel
          </button>
          <button class="danger" type="submit" disabled>
            Remove
          </button>
        </div>
      </form>
    </dialog>
    <script dangerouslySetInnerHTML={{ __html: REMOVE_JS }} />
  </>
);

const REMOVE_JS = `
(function () {
  var d = document.getElementById("rmask"),
    f = d.querySelector("form"),
    box = f.elements.typed,
    go = f.querySelector("[type=submit]"),
    tip = document.getElementById("rmask-tip"),
    fold = ${FOLD_JS},
    word = "";
  function check() {
    go.disabled = !word || fold(box.value) !== word;
  }
  function no(e) {
    e.preventDefault();
    tip.textContent = "Pasting is off here. Please type it.";
  }
  document.querySelectorAll("[data-remove]").forEach(function (b) {
    b.onclick = function () {
      f.reset();
      tip.textContent = "";
      f.elements.id.value = b.dataset.remove;
      word = fold(b.dataset.word);
      d.querySelector("[data-who]").textContent = b.dataset.name;
      d.querySelector("[data-word]").textContent = b.dataset.word;
      check();
      d.showModal();
      box.focus();
    };
  });
  box.addEventListener("paste", no);
  box.addEventListener("drop", no);
  box.addEventListener("beforeinput", function (e) {
    if (/^insertFrom(Paste|Drop|Yank)/.test(e.inputType)) no(e);
  });
  box.addEventListener("input", function () {
    tip.textContent = "";
    check();
  });
  d.querySelector("[data-close]").onclick = function () {
    d.close();
  };
  d.addEventListener("click", function (e) {
    if (e.target === d) d.close();
  });
  f.addEventListener("submit", function (e) {
    check();
    if (go.disabled) return e.preventDefault();
    setTimeout(function () {
      go.disabled = true;
    });
  });
})();
`;
