---
name: youtube-livestream-runbook
description: Turn a livestream plan into a pre-live runbook (run-of-show, title/description pack, pinned chat prompts, moderation wordlist, checklist) and mine a post-stream chat log for clip candidates ranked by chat velocity, question density and hype. Use when a creator is preparing a YouTube/Twitch live stream or wants clip moments from a finished stream's chat.
---

# Live Stream Runbook + Clip Miner

Two halves around one stream: plan it before going live, mine it after.

## Inputs

Pre-live:
- Stream topic and title draft
- Planned duration in minutes
- Segments with minutes each, tagged by kind: `content`, `guest`, `qa`, `sponsor`, `cta`, `break`
- Guest names, sponsor name, call to action (all optional)

Post-live:
- Chat log pasted as `HH:MM:SS user: message` lines or CSV `timestamp,user,message`

## Workflow

1. **Run of show.** Build cumulative clock times from segment durations. Compare the total against the planned duration and flag any overrun explicitly — never silently stretch the plan.
2. **Title/description pack.** Offer the creator's draft plus generated alternatives, a description with chapter lines from the run of show, and a paid-promotion line when a sponsor exists.
3. **Pinned prompts.** One prompt per segment, written for its kind (Q&A prompts ask for questions; sponsor prompts thank the sponsor). The creator posts each at its clock time.
4. **Moderation wordlist.** Start from the built-in categories (spam & links, crypto & money scams, self-promo, harassment & slurs). Always tell the creator to review and expand it for their community before use — it is a starter, not a complete shield. Export one term per line with `# Category:` headers.
5. **Checklist.** Tech, chat, content, guest/sponsor (only when relevant), and after-stream items.
6. **Clip mining.** Parse the chat log (report how many malformed lines were skipped). Score 90-second windows (30s step) as `2 × velocity ratio + 0.6 × questions + 0.5 × hype`, where velocity ratio is window messages/min divided by the stream baseline. Only windows at ≥1.8× baseline with ≥8 messages become candidates; suppress neighbours within 120s; return the top 6 with timestamp, reason, suggested clip title, hook line, and sample chat lines.
7. **Recap.** Draft a post with the stream title, top moments, and a next-stream teaser slot for the creator to fill.

## Honesty rules

- Clip scores are a **heuristic for where to look**, not proof a moment will perform. Say so every time; the creator should watch each candidate before clipping.
- A flat chat must produce the honest "no strong moments" result — never lower the threshold to manufacture candidates.
- Chat formats differ by platform and exporter. If parsing skips many lines, say how many and ask for the other supported format rather than guessing.
- The wordlist is a starter. Never present it as complete protection; slur/harassment coverage must be expanded by the creator.
- Never invent stream facts (guest quotes, sponsor terms, dates) that were not in the inputs. Leave teaser slots visibly blank for the creator.

## Implementation

Pure local logic in `runbook.js` (`buildRunbook`, `parseChatLog`, `scoreMoments`, `buildRecap`), no network, no dependencies. Run `npm test` for the known-answer suite (clock maths, parsers, scoring fixtures, flat-chat honesty).
