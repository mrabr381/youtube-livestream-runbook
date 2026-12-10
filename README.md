# Live Stream Runbook + Clip Miner

![Live Stream Runbook + Clip Miner](assets/hero.svg)

[![CI](https://github.com/mrabr381/youtube-livestream-runbook/actions/workflows/ci.yml/badge.svg)](https://github.com/mrabr381/youtube-livestream-runbook/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/mrabr381/youtube-livestream-runbook)](https://github.com/mrabr381/youtube-livestream-runbook/stargazers)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-support-FFDD00?logo=buy-me-a-coffee&logoColor=black)](https://www.buymeacoffee.com/muhammadabubakar)

Small streamers go live without a plan, lose control of chat, then can't find the good moments afterwards. This free browser tool covers both halves: **before** the stream it builds your run-of-show, title/description pack, pinned chat prompts, moderation wordlist and pre-live checklist; **after** the stream it mines your chat log for the moments worth clipping.

**▶ Live demo:** https://mrabr381.github.io/youtube-livestream-runbook/

![Demo: sample runbook, then clip mining the sample chat log](assets/demo.gif)

## What it does

**Pre-live runbook** — enter your topic, planned duration, segments (with minutes and kind: content / guest / Q&A / sponsor / CTA / break), guests, sponsor and call to action. You get:

- A run-of-show table with clock times computed from segment durations — change any segment and every later clock shifts; overruns against your planned duration are flagged before you go live.
- A title + description pack with chapter lines generated from the run of show.
- A pinned chat prompt for every segment, written for its kind.
- A moderation wordlist starter by category (spam & links, crypto & money scams, self-promo, harassment & slurs) — editable, exportable as plain text, one term per line.
- A pre-live checklist (audio test, backup recording, mod assigned, pinned message ready…), with guest and sponsor items added only when relevant.

**Post-live clip miner** — paste a chat log (`HH:MM:SS user: message` lines or CSV `timestamp,user,message`) and get up to 6 clip candidates, each with timestamp, score, the reason it ranked, a suggested clip window, a title and a hook line — plus a recap post draft.

## Real sample output

The demo preloads a fictional 90-minute history Q&A stream ("The Village That Vanished Overnight") and its 287-message chat log, generated deterministically by [`samples/generate-samples.js`](samples/generate-samples.js) with a planted chat spike at 00:42:10.

Run of show (excerpt):

```
0:00–0:05  Cold open & welcome (5 min)
0:05–0:15  Tonight's mystery: Ashcombe (10 min)
0:15–0:40  Deep dive: the evidence (25 min)
0:40–1:00  Guest Q&A with Dr. Elena Marsh (20 min)
1:00–1:15  Chat questions (15 min)
1:15–1:20  Sponsor break & newsletter (5 min)
1:20–1:30  Wrap-up & next stream teaser (10 min)
```

Clip candidates mined from the sample chat:

```
#1 0:42:16 score 30.1 — chat velocity 6.8× baseline, 9 questions and 22 hype messages in 90s | clip 0:42:01–0:43:16
#2 1:10:16 score 17.1 — chat velocity 3.7× baseline, 16 questions and 0 hype messages in 90s | clip 1:10:01–1:11:16
#3 0:24:46 score 15.6 — chat velocity 3.3× baseline, 15 questions and 0 hype messages in 90s | clip 0:24:31–0:25:46
#4 0:58:46 score 10.4 — chat velocity 3.1× baseline, 2 questions and 6 hype messages in 90s | clip 0:58:31–0:59:46
#5 0:12:16 score 9.9 — chat velocity 3.1× baseline, 2 questions and 5 hype messages in 90s | clip 0:12:01–0:13:16
#6 1:21:46 score 8.9 — chat velocity 2.9× baseline, 1 questions and 5 hype messages in 90s | clip 1:21:31–1:22:46
```

The planted spike ranks #1, as it should: its 90-second window holds 33 messages = 22/min against a 3.21/min stream baseline (6.8×).

## How scoring works

The chat log is scanned in 90-second windows with a 30-second step. Each window scores:

```
score = 2 × velocity ratio + 0.6 × questions + 0.5 × hype messages
```

- **Velocity ratio** = messages/min in the window ÷ the stream's overall baseline messages/min.
- **Questions** = messages containing `?`.
- **Hype** = ALL-CAPS messages, hype keywords ("clip", "wow", "no way"…), or emoji bursts (3+ emoji).

A window only becomes a candidate at **≥1.8× baseline velocity with ≥8 messages**; neighbouring windows within 120 seconds are suppressed so one spike doesn't fill the list. That threshold is deliberate: a flat, steady chat returns an honest **"no strong moments"** result instead of manufactured candidates (try the "Flat chat (honesty test)" button in the demo).

## Honest limits

- **Clip mining is a heuristic, not performance proof.** Chat spikes tell you where to look; watch each moment before clipping. A quiet-but-great segment won't rank.
- **Chat formats differ by platform and exporter.** Two formats are supported; malformed lines are skipped and counted, never guessed at.
- **The wordlist is a starter, not a shield.** Review and expand it for your community — especially slur and harassment variants — before relying on it.
- **The sample stream is fictional.** "Ashcombe", Dr. Elena Marsh and Northlight VPN are invented for the demo; the chat log is generated, not recorded.

## Run it yourself

No build step, no dependencies. Open `index.html` in a browser, or:

```bash
npm test   # 15 known-answer tests: clock maths, parsers, scoring fixtures, flat-chat honesty
```

Regenerate the sample data with `node samples/generate-samples.js` (deterministic — same output every run).

## Agent skill

[`SKILL.md`](SKILL.md) packages the same workflow for AI agents: stream plan → runbook, chat log → clip candidates, with the honesty rules above built in.

## Support

If this saves you a stream-planning headache, a ⭐ on GitHub helps other small streamers find it.

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-support-FFDD00?logo=buy-me-a-coffee&logoColor=black)](https://www.buymeacoffee.com/muhammadabubakar)

MIT © Muhammad AbuBakar Azam
