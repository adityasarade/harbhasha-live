import type { LangCode } from "@/core/types";
import type { Show } from "@/client/show";
import { Icon } from "./icons";
import { Said } from "./Native";
import { VoiceChart } from "./VoiceChart";

/** Measured on 27 December 2026 on the live site: the sample's yorker line, as sound, into four languages at once. Middle of three runs. */
const STEPS = [
  { at: 0.1, title: "Heard", by: "Saaras v4", text: "The line is written down, in whichever of 23 languages it was spoken." },
  { at: 0.2, title: "Understood", by: "Prism", text: "Is this a live call, the score, or two people chatting? Is it a big play? That sets the tone of everything after." },
  { at: 0.6, title: "Called again and checked", by: "Sarvam 105B and Prism", text: "Each language gets its own call, the way its commentators talk. Every name, number and wicket is checked against the original." },
  { at: 2.5, title: "Spoken", by: "Bulbul v4", text: "In that commentator's own dubbing voice, with the rise and fall of the original. The last of four languages is ready here." },
];
const HOLD_S = 12;
const READY_S = STEPS.at(-1)!.at;

/** What this is and how it works, for people who have just watched it. */
export function Story({ show, lang, onKey }: { show: Show; lang: LangCode; onKey: () => void }) {
  return (
    <div className="page grid grid-cols-[minmax(0,1fr)] gap-20 pt-20 pb-16 sm:gap-28 sm:pt-28 sm:pb-24">
      <section aria-labelledby="voice" className="grid grid-cols-[minmax(0,1fr)] gap-8">
        <Heading id="voice" title="The dub follows the voice, not only the words">
          When the commentator shouts, the dub shouts. When they give the score, it just gives the score. HarBhasha measures how each line was said and
          says it that way in every language. Each commentator keeps one voice of their own throughout.
        </Heading>
        <VoiceChart show={show} lang={lang} />
      </section>

      <section aria-labelledby="check" className="grid grid-cols-[minmax(0,1fr)] gap-8">
        <Heading id="check" title="It checks the call before it makes it">
          Ordinary translation takes cricket word by word. In our tests it lost this wicket completely. HarBhasha compares every line with what the
          commentator said. If a line fails, it is written again. If it fails twice, a plain version must pass, or nothing airs.
        </Heading>
        <div className="grid gap-4 lg:grid-cols-2">
          <p className="text-lg lg:col-span-2">“Bowled him! Right through the gate!”</p>
          <div className="rounded-xl bg-panel p-5 sm:p-6">
            <p className="flex items-center gap-2 font-semibold text-rose">
              <Icon name="close" /> Refused
            </p>
            <Said code="hi-IN" className="mt-3 text-xl text-white/75 line-through decoration-rose decoration-1">
              बॉलर ने बैट्समैन को बॉल, उसके बैट और पैड के बीच के गैप से डाली।
            </Said>
            <p className="mt-2 text-muted">The bowler put the ball through the gap between bat and pad. It never says he is out.</p>
          </div>
          <div className="rounded-xl bg-raised p-5 sm:p-6">
            <p className="flex items-center gap-2 font-semibold text-mint">
              <Icon name="check" /> On air
            </p>
            <Said code="hi-IN" className="mt-3 text-2xl font-semibold">
              बोल्ड! बल्ले और पैड के बीच से अंदर घुस गई गेंद!
            </Said>
            <p className="mt-2 text-muted">Bowled! The ball sneaks in between bat and pad!</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="time" className="grid grid-cols-[minmax(0,1fr)] gap-8">
        <Heading id="time" title="Ready long before the picture is">
          The picture is held for {HOLD_S} seconds, like the delay on any live channel. A line is usually ready in two or three, so there is time for a
          second try if it fails its check or comes back in the wrong tone.
        </Heading>
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-raised" aria-hidden>
            <span className="block h-full rounded-full bg-gold" style={{ width: `${(READY_S / HOLD_S) * 100}%` }} />
          </div>
          <div className="mt-2 flex justify-between text-[0.9375rem] text-muted">
            <span style={{ marginLeft: `${(READY_S / HOLD_S) * 100}%` }} className="-translate-x-1/2">
              Ready
            </span>
            <span>On air</span>
          </div>
        </div>
        <ol className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => (
            <li key={s.title}>
              <h3 className="flex items-baseline justify-between gap-3 text-xl">
                {s.title}
                <span className="font-medium text-muted tabular-nums">{s.at} s</span>
              </h3>
              <p className="mt-0.5 text-gold">{s.by}</p>
              <p className="mt-2 text-pretty text-white/85">{s.text}</p>
            </li>
          ))}
        </ol>
        <p className="max-w-[80ch] text-[0.9375rem] text-muted">
          Timed on this site on 27 December 2026: one line of the match above, sent as sound, into four languages at once. Middle of three runs.
        </p>
      </section>

      <section aria-labelledby="air" className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-16 gap-y-8 lg:grid-cols-2">
        <div>
          <Heading id="air" title="Built to sit in a broadcast chain">
            Point it at a live feed. Out comes one stream with an audio track and subtitles for each language, crowd sound kept, ready for any player that
            lets viewers choose their audio. In our test on real commentary it cost about ₹170 an hour for each language.
          </Heading>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button type="button" className="plain" onClick={onKey}>
              <Icon name="key" />
              Use your own Sarvam key
            </button>
            <a className="plain" href="https://github.com/adityasarade/harbhasha-live#readme">
              Read how to set it up
            </a>
          </div>
        </div>
        <pre className="overflow-x-auto rounded-xl bg-panel p-5 text-[0.9375rem] leading-relaxed text-white/85 sm:p-6">
          <code>{`npm run broadcast -- \\
  --input rtmp://your-feed/match \\
  --source en-IN --langs hi-IN,ta-IN,bn-IN \\
  --domain cricket --out live/`}</code>
        </pre>
      </section>
    </div>
  );
}

function Heading({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 id={id} className="max-w-[22ch] text-3xl sm:text-[2.75rem]">
        {title}
      </h2>
      <p className="mt-4 max-w-[68ch] text-lg text-pretty text-muted">{children}</p>
    </div>
  );
}
