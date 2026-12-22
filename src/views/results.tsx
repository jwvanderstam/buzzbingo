import type { Standing } from "../domain/rank";
import type { Activity, GamedayResults, TimelineEntry, WordStat } from "../domain/results";
import { Page } from "./layout";

export function ResultsPage(props: { gid: string; results: GamedayResults; startedAt: number; isHost: boolean }) {
  const r = props.results;
  return (
    <Page title="Results" script="forms">
      <h1>The Greatest Results</h1>
      <p class="muted">
        {r.players} {r.players === 1 ? "player" : "players"}, {r.totalMarks} words tapped in total.
      </p>
      <MostHeard words={r.words} />
      <FinalBoard leaderboard={r.leaderboard} />
      <section aria-labelledby="timeline">
        <h2 id="timeline">Timeline</h2>
        {r.partial && (
          <p class="notice">
            Busy game! The timeline and chart only cover the first part of the game. The leaderboard and buzzword counts
            above are complete.
          </p>
        )}
        <Timeline entries={r.timeline} startedAt={props.startedAt} />
        {r.activity.buckets.length > 0 && <ActivityChart activity={r.activity} />}
      </section>
      <p>
        <a class="btn" href={props.isHost ? `/g/${props.gid}/host` : `/g/${props.gid}`}>
          Back
        </a>
        <a class="btn" href="/">
          Start a new gameday
        </a>
      </p>
    </Page>
  );
}

function MostHeard(props: { words: WordStat[] }) {
  const [top, ...rest] = props.words;
  return (
    <section class="result-hero" aria-labelledby="most-heard">
      <h2 id="most-heard">Most-heard buzzword</h2>
      {top ? (
        <>
          <p class="hero-word">{top.word}</p>
          <p class="muted">
            Tapped by {top.heardBy} of the {top.onCards} {top.onCards === 1 ? "player" : "players"} who had it on their
            card.
          </p>
        </>
      ) : (
        <p class="muted">Nobody tapped anything this time.</p>
      )}
      {rest.length > 0 && (
        <ol class="word-rank" start={2}>
          {rest.slice(0, 4).map((w) => (
            <li>
              {w.word}{" "}
              <span class="muted">
                ({w.heardBy} of {w.onCards})
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function FinalBoard(props: { leaderboard: Standing[] }) {
  return (
    <section aria-labelledby="final-board">
      <h2 id="final-board">Leaderboard</h2>
      {props.leaderboard.length === 0 ? (
        <p class="muted">No players.</p>
      ) : (
        <ol class="leaderboard">
          {props.leaderboard.map((p) => (
            <li>
              <span>{p.nickname}</span>
              <span class="score">
                {p.bingoAt ? (
                  <span>
                    ★ <LocalTime at={p.bingoAt} /> · {p.markCount}
                  </span>
                ) : (
                  `${p.markCount} marked`
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Timeline(props: { entries: TimelineEntry[]; startedAt: number }) {
  return (
    <ol class="timeline">
      {props.entries.map((e) => (
        <li class={`tl-${e.kind}`}>
          <span class="tl-time">
            <LocalTime at={e.at} />
            {e.kind !== "start" && <span class="muted"> {elapsed(props.startedAt, e.at)}</span>}
          </span>
          <span>
            <TimelineText e={e} />
          </span>
        </li>
      ))}
    </ol>
  );
}

function TimelineText({ e }: { e: TimelineEntry }) {
  switch (e.kind) {
    case "start":
      return <>Gameday started</>;
    case "first-mark":
      return (
        <>
          First buzzword: <strong>{e.word}</strong>, tapped by {e.nickname}
        </>
      );
    case "bingo":
      return (
        <>
          <strong>{e.nickname}</strong> got BINGO{e.place === 1 ? " first" : ` (#${e.place})`}
        </>
      );
    case "end":
      return <>Game over</>;
  }
}

const CHART = { width: 240, height: 60 };

function ActivityChart({ activity }: { activity: Activity }) {
  const { width, height } = CHART;
  const max = Math.max(1, ...activity.buckets);
  const step = width / activity.buckets.length;
  return (
    <figure class="activity">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Taps over time, from the first tap to the last">
        {activity.buckets.map((n, i) => {
          const h = n === 0 ? 0 : Math.max(2, (n / max) * (height - 2));
          return (
            <rect
              x={(i * step + 0.5).toFixed(2)}
              y={(height - h).toFixed(2)}
              width={(step - 1).toFixed(2)}
              height={h.toFixed(2)}
              rx="1"
            >
              <title>{`${n} ${n === 1 ? "tap" : "taps"}`}</title>
            </rect>
          );
        })}
      </svg>
      <figcaption class="muted">
        Taps over time, <LocalTime at={activity.from} /> to <LocalTime at={activity.to} />
      </figcaption>
    </figure>
  );
}

/** The server renders UTC; client/forms.ts rewrites it to the viewer's local time. */
function LocalTime(props: { at: number }) {
  const iso = new Date(props.at).toISOString();
  return (
    <time datetime={iso} data-local="">
      {`${iso.slice(11, 16)} UTC`}
    </time>
  );
}

function elapsed(from: number, at: number): string {
  const mins = Math.max(0, Math.round((at - from) / 60000));
  return mins >= 60 ? `+${Math.floor(mins / 60)}h ${mins % 60}m` : `+${mins} min`;
}
