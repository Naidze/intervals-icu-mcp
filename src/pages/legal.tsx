// What the privacy policy and the terms of use share: who runs it, where to write, and the look (a green top, the short
// version, then sections with their list on the left on wide screens; src/styles/legal.css).

import { WATTS_HOST } from "../config.js";
import type { Child } from "../jsx.js";
import { LEGAL_CSS } from "../styles/styles.gen.js";
import { page } from "./layout.js";

// Forwarded to the owner by Cloudflare Email Routing.
export const Contact = () => (
  <a href={`mailto:privacy@${WATTS_HOST}`} style="white-space:nowrap">
    privacy@{WATTS_HOST}
  </a>
);

// Rows of "what: about it".
export const Rows = ({ list }: { list: [what: string, about: Child][] }) => (
  <dl>
    {list.map(([what, about]) => (
      <div>
        <dt>{what}</dt>
        <dd>{about}</dd>
      </div>
    ))}
  </dl>
);

// Who runs Watts Next and is responsible for its data (the user chose to show name and country, 2026-12-23).
export const RUN_BY = "Mantas Naidzinavičius, in Lithuania";

export type Section = [id: string, title: string, text: Child];

interface LegalPage {
  title: string;
  name: string;
  icon: Child;
  /** Where the name leads. */
  home: string;
  /** Under the title. */
  lead: string;
  updated: string;
  /** The points at the top. */
  short: [string, string][];
  sections: Section[];
  /** Below the last section. */
  end: Child;
}

export function legalPage({ title, name, icon, home, lead, updated, short, sections, end }: LegalPage) {
  const hero = (
    <header class="green phead">
      <div>
        <a class="brand" href={home}>
          {icon}
          {name}
        </a>
      </div>
      <h1>{title}</h1>
      <p>
        <span>{lead}</span>
      </p>
      <p class="when">Last updated {updated}</p>
    </header>
  );
  return page(
    `${title} · ${name}`,
    <>
      <ul class="short">
        {short.map(([point, about]) => (
          <li>
            <b>{point}</b>
            {about}
          </li>
        ))}
      </ul>
      <div class="cols">
        <nav class="toc" aria-label="On this page">
          {sections.map(([id, heading]) => (
            <a href={`#${id}`}>{heading}</a>
          ))}
        </nav>
        <div class="text">
          {sections.map(([id, heading, text]) => (
            <section id={id}>
              <h2>{heading}</h2>
              {text}
            </section>
          ))}
          <p class="gap">{end}</p>
        </div>
      </div>
    </>,
    { hero, css: LEGAL_CSS, icon },
  );
}
