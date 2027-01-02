// The 40-second film on the welcome page: a picture until it's tapped, so nobody downloads the video without asking
// for it. Tall on phones, wide on wider screens. Without scripts the link opens the video by itself.

const FILM = "/watts-next/welcome/film-";
// Browsers keep the film and its pictures for good (public/_headers): raise this when they change.
const FILM_V = "?v=3";

export const Film = () => (
  <a class="w-film" href={`${FILM}wide.mp4${FILM_V}`} data-tall={`${FILM}tall.mp4${FILM_V}`}>
    <picture>
      <source media="(max-width: 699px)" srcset={`${FILM}tall.webp${FILM_V}`} width="720" height="1280" />
      <img src={`${FILM}wide.webp${FILM_V}`} width="1280" height="720" alt="" loading="lazy" />
    </picture>
    <span class="w-play">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" />
      </svg>
      Watch<small>with sound</small>
    </span>
  </a>
);

// The video starts inside the tap itself: iPhones only play sound then.
export const FILM_JS = `
(function () {
  var a = document.querySelector(".w-film");
  if (!a) return;
  a.addEventListener("click", function (e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    var tall = matchMedia("(max-width: 699px)").matches,
      v = document.createElement("video"),
      src = tall ? a.dataset.tall : a.href;
    v.className = "w-film";
    v.controls = true;
    v.playsInline = true;
    v.width = tall ? 720 : 1280;
    v.height = tall ? 1280 : 720;
    v.poster = a.querySelector("img").currentSrc;
    v.setAttribute("aria-label", "Film about Watts Next");
    v.src = src;
    v.onerror = function () {
      location.href = src;
    };
    a.replaceWith(v);
    v.focus();
    var p = v.play();
    if (p) p.catch(function () {});
  });
})();
`;
