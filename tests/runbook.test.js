const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../runbook.js');

// ---------- run of show ----------
test('run-of-show clock maths: 10+25+5 starts at 0:00, 0:10, 0:35', () => {
  const ros = R.buildRunOfShow({
    plannedMinutes: 40,
    segments: [
      { name: 'Intro', minutes: 10 },
      { name: 'Main', minutes: 25 },
      { name: 'Outro', minutes: 5 },
    ],
  });
  assert.deepEqual(ros.rows.map((r) => r.startClock), ['0:00', '0:10', '0:35']);
  assert.deepEqual(ros.rows.map((r) => r.endClock), ['0:10', '0:35', '0:40']);
  assert.equal(ros.totalMinutes, 40);
  assert.equal(ros.status, 'exact');
  assert.equal(ros.overBy, 0);
});

test('over-duration is flagged with the overrun amount', () => {
  const ros = R.buildRunOfShow({
    plannedMinutes: 30,
    segments: [{ name: 'A', minutes: 20 }, { name: 'B', minutes: 20 }],
  });
  assert.equal(ros.status, 'over');
  assert.equal(ros.overBy, 10);
  const under = R.buildRunOfShow({ plannedMinutes: 60, segments: [{ name: 'A', minutes: 20 }] });
  assert.equal(under.status, 'under');
  assert.equal(under.overBy, -40);
});

test('changing an early segment duration shifts later clock times', () => {
  const base = R.buildRunOfShow({ plannedMinutes: 90, segments: [{ name: 'A', minutes: 10 }, { name: 'B', minutes: 10 }] });
  const longer = R.buildRunOfShow({ plannedMinutes: 90, segments: [{ name: 'A', minutes: 25 }, { name: 'B', minutes: 10 }] });
  assert.equal(base.rows[1].startClock, '0:10');
  assert.equal(longer.rows[1].startClock, '0:25');
});

test('runbook pack: chapters, prompts, checklist react to guests and sponsor', () => {
  const rb = R.buildRunbook({
    topic: 'Test Topic', plannedMinutes: 20, guests: ['Guest One'], sponsor: 'Acme',
    segments: [{ name: 'Intro', minutes: 10, kind: 'content' }, { name: 'Chat Q&A', minutes: 10, kind: 'qa' }],
  });
  assert.match(rb.titlePack.chapters, /0:00:00 Intro/);
  assert.match(rb.titlePack.chapters, /0:10:00 Chat Q&A/);
  assert.equal(rb.pinnedPrompts.length, 2);
  assert.match(rb.pinnedPrompts[1].prompt, /Q&A is open/);
  assert.ok(rb.checklist.some((c) => c.id === 'guest'));
  assert.ok(rb.checklist.some((c) => c.id === 'sponsor'));
  const plain = R.buildRunbook({ topic: 'T', plannedMinutes: 10, segments: [{ name: 'A', minutes: 10 }] });
  assert.ok(!plain.checklist.some((c) => c.id === 'guest'));
});

// ---------- wordlist ----------
test('wordlist export: one term per line, categories preserved on round-trip', () => {
  const text = R.exportWordlist();
  const groups = R.parseWordlistExport(text);
  assert.deepEqual(groups.map((g) => g.category), R.WORDLIST.map((g) => g.category));
  for (let i = 0; i < groups.length; i++) assert.deepEqual(groups[i].terms, R.WORDLIST[i].terms);
  const termLines = text.split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  assert.equal(termLines.length, R.WORDLIST.reduce((n, g) => n + g.terms.length, 0));
});

// ---------- chat parser ----------
test('parser: HH:MM:SS user: message format', () => {
  const { messages, skipped } = R.parseChatLog('00:01:05 MartaK: hello all\n00:01:20 Benji: hi!');
  assert.equal(messages.length, 2);
  assert.equal(skipped, 0);
  assert.equal(messages[0].t, 65);
  assert.equal(messages[0].user, 'MartaK');
  assert.equal(messages[1].text, 'hi!');
});

test('parser: CSV timestamp,user,message with header and commas in text', () => {
  const { messages, skipped } = R.parseChatLog('timestamp,user,message\n00:02:00,SamW,hello, everyone\n00:02:30,LenaHistory,great stream');
  assert.equal(messages.length, 2);
  assert.equal(skipped, 0);
  assert.equal(messages[0].t, 120);
  assert.equal(messages[0].text, 'hello, everyone');
});

test('parser: malformed lines are skipped and counted; MM:SS works', () => {
  const { messages, skipped } = R.parseChatLog('not a chat line\n12:30 SamW: short ts\n@@@\n00:00:10 A: ok');
  assert.equal(messages.length, 2);
  assert.equal(skipped, 2);
  assert.equal(messages[1].t, 750);
});

// ---------- scoring ----------
function flatChat(n, stepSec) {
  const lines = [];
  for (let i = 0; i < n; i++) lines.push(R.fmtClock(i * stepSec) + ' User' + (i % 5) + ': steady message ' + i);
  return R.parseChatLog(lines.join('\n')).messages;
}

test('scoring: planted spike window scores highest and ranks #1', () => {
  const msgs = flatChat(120, 45); // baseline 1.33/min over 90 min
  for (let i = 0; i < 20; i++) msgs.push({ t: 2530 + i * 3, user: 'Hype' + i, text: i % 3 === 0 ? 'WAIT WHAT??' : 'clip this!!' });
  msgs.sort((a, b) => a.t - b.t);
  const res = R.scoreMoments(msgs);
  assert.ok(res.candidates.length >= 1);
  assert.ok(Math.abs(res.candidates[0].start - 2530) <= 60, 'top candidate near planted spike, got ' + res.candidates[0].timestamp);
  assert.ok(res.candidates[0].ratio >= 3);
});

test('scoring: hand-checked velocity for a known window', () => {
  // 90 messages evenly over 45 minutes = exactly 2.0/min baseline, plus 12 extra in one 90s window.
  const msgs = [];
  for (let i = 0; i < 90; i++) msgs.push({ t: i * 30, user: 'U' + i, text: 'steady' });
  for (let i = 0; i < 12; i++) msgs.push({ t: 900 + i * 5, user: 'S' + i, text: 'wow clip' });
  msgs.sort((a, b) => a.t - b.t);
  const res = R.scoreMoments(msgs);
  // span = 0..2670s = 44.5 min; baseline = 102/44.5 = 2.29/min
  assert.ok(Math.abs(res.baselinePerMin - 2.29) < 0.02, 'baseline ' + res.baselinePerMin);
  const top = res.candidates[0];
  assert.ok(top, 'expected a candidate');
  // window at 900s holds 3 steady (900,930,960) + 12 spike = 15 msgs → 10/min → ratio 10/2.29 = 4.4
  assert.equal(top.count, 15);
  assert.ok(Math.abs(top.ratio - 4.4) < 0.15, 'ratio ' + top.ratio);
  assert.equal(top.hype, 12);
});

test('scoring: flat chat yields the honest no-strong-moments state', () => {
  const res = R.scoreMoments(flatChat(180, 30)); // perfectly even 2/min
  assert.equal(res.candidates.length, 0);
  assert.equal(res.honest, 'no-strong-moments');
});

test('scoring: question density is counted separately from hype', () => {
  const msgs = flatChat(90, 60);
  for (let i = 0; i < 10; i++) msgs.push({ t: 1800 + i * 6, user: 'Q' + i, text: 'what happened next?' });
  msgs.sort((a, b) => a.t - b.t);
  const res = R.scoreMoments(msgs);
  assert.ok(res.candidates.length >= 1);
  assert.ok(res.candidates[0].questions >= 8, 'questions ' + res.candidates[0].questions);
  assert.match(res.candidates[0].reason, /questions/);
});

test('hype detection: caps, keywords, emoji bursts', () => {
  assert.equal(R.isHype('THIS IS HUGE'), true);
  assert.equal(R.isHype('clip this please'), true);
  assert.equal(R.isHype('🔥🔥🔥'), true);
  assert.equal(R.isHype('a calm normal message'), false);
  assert.equal(R.isQuestion('really?'), true);
});

// ---------- recap + sample ----------
test('recap contains the top moment timestamp and next-stream slot', () => {
  const res = R.scoreMoments(flatChat(120, 45).concat(
    Array.from({ length: 20 }, (_, i) => ({ t: 2530 + i * 3, user: 'H' + i, text: 'clip this!!' }))
  ).sort((a, b) => a.t - b.t));
  const recap = R.buildRecap({ topic: 'Test Stream' }, res, 'Friday 7pm — The Sealed Well');
  assert.ok(recap.includes(res.candidates[0].timestamp));
  assert.ok(recap.includes('Friday 7pm'));
});

test('bundled sample: 90-min plan totals 90, spike at 00:42 ranks #1, 6 moments', () => {
  const plan = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'samples', 'sample-plan.json'), 'utf8'));
  const chat = fs.readFileSync(path.join(__dirname, '..', 'samples', 'sample-chatlog.txt'), 'utf8');
  const rb = R.buildRunbook(plan);
  assert.equal(rb.runOfShow.totalMinutes, 90);
  assert.equal(rb.runOfShow.status, 'exact');
  const parsed = R.parseChatLog(chat);
  assert.ok(parsed.total >= 280 && parsed.total <= 320, 'sample size ' + parsed.total);
  assert.equal(parsed.skipped, 0);
  const res = R.scoreMoments(parsed.messages);
  assert.equal(res.candidates.length, 6);
  assert.ok(res.candidates[0].start >= 2500 && res.candidates[0].start <= 2580,
    'planted spike at 00:42:10 (2530s) must rank #1, got ' + res.candidates[0].timestamp);
});
