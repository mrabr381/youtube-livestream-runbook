// youtube-livestream-runbook — pure logic (no DOM, no network).
// Works in the browser (window.Runbook) and in Node tests (module.exports).
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Runbook = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- time helpers ----------
  function fmtClock(totalSeconds) {
    const s = Math.max(0, Math.round(totalSeconds));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  }
  function fmtClockShort(totalMinutes) {
    const m = Math.round(totalMinutes);
    return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');
  }
  function parseTimestamp(str) {
    if (str == null) return null;
    const t = String(str).trim();
    if (/^\d+(\.\d+)?$/.test(t)) return Math.round(parseFloat(t)); // plain seconds
    const parts = t.split(':').map((p) => p.trim());
    if (parts.length < 2 || parts.length > 3) return null;
    if (!parts.every((p) => /^\d{1,2}(\.\d+)?$/.test(p))) return null;
    const nums = parts.map(Number);
    if (nums.some((n) => !isFinite(n) || n < 0)) return null;
    if (nums.length === 2) return Math.round(nums[0] * 60 + nums[1]);
    return Math.round(nums[0] * 3600 + nums[1] * 60 + nums[2]);
  }

  // ---------- A) run of show ----------
  // plan: { topic, titleDraft, plannedMinutes, guests:[], sponsor, cta, segments:[{name, minutes, kind}] }
  // kind: content | guest | sponsor | cta | qa | break
  function buildRunOfShow(plan) {
    const segments = (plan.segments || []).filter((s) => s && String(s.name || '').trim());
    let cursor = 0;
    const rows = segments.map((s, i) => {
      const minutes = Math.max(0, Number(s.minutes) || 0);
      const row = {
        index: i + 1,
        name: String(s.name).trim(),
        kind: s.kind || 'content',
        minutes,
        startMin: cursor,
        endMin: cursor + minutes,
        startClock: fmtClockShort(cursor),
        endClock: fmtClockShort(cursor + minutes),
        startSeconds: cursor * 60,
      };
      cursor += minutes;
      return row;
    });
    const totalMinutes = cursor;
    const planned = Number(plan.plannedMinutes) || 0;
    const overBy = planned > 0 ? totalMinutes - planned : 0;
    return {
      rows,
      totalMinutes,
      plannedMinutes: planned,
      overBy,
      status: planned <= 0 ? 'no-plan' : overBy > 0 ? 'over' : overBy < 0 ? 'under' : 'exact',
      endClock: fmtClockShort(totalMinutes),
    };
  }

  function buildTitlePack(plan, ros) {
    const topic = String(plan.topic || 'Live stream').trim();
    const draft = String(plan.titleDraft || '').trim();
    const guests = (plan.guests || []).filter(Boolean);
    const titles = [];
    if (draft) titles.push(draft);
    titles.push(topic + (guests.length ? ' — Live Q&A with ' + guests.join(' & ') : ' — Live Q&A'));
    titles.push('LIVE: ' + topic + ' (your questions answered)');
    const chapters = ros.rows.map((r) => fmtClock(r.startSeconds) + ' ' + r.name).join('\n');
    const descLines = [
      topic + ' — live.',
      '',
      guests.length ? 'Joined by ' + guests.join(', ') + '.' : 'Bring your questions — chat Q&A throughout.',
      '',
      'Chapters:',
      chapters,
      '',
      'Ask questions in chat with a "?" so we can spot them.',
    ];
    if (plan.sponsor) descLines.push('', 'Sponsored by ' + plan.sponsor + ' (paid promotion).');
    if (plan.cta) descLines.push('', plan.cta);
    const tags = ['live stream', 'q&a', topic.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim()].filter(Boolean);
    return { titles: [...new Set(titles)], description: descLines.join('\n'), chapters, tags };
  }

  const PROMPT_TEMPLATES = {
    content: (r) => '📌 Now: ' + r.name + ' — drop your questions with a "?" and we will pick them up in the Q&A.',
    guest: (r, plan) => '📌 ' + r.name + ' — welcome ' + ((plan.guests || []).filter(Boolean).join(' & ') || 'our guest') + '! Questions for them in chat, please.',
    qa: (r) => '📌 ' + r.name + ' — chat Q&A is open. One question per message, start with "Q:" if you can.',
    sponsor: (r, plan) => '📌 Quick break — thanks to ' + (plan.sponsor || 'our sponsor') + ' for supporting the stream. Back in a moment.',
    cta: (r, plan) => '📌 ' + (plan.cta || 'Enjoying the stream? Subscribe and turn on notifications for the next live.'),
    break: (r) => '📌 Short break — stretch, refill your drink. We are back shortly; keep the questions coming.',
  };
  function buildPinnedPrompts(plan, ros) {
    return ros.rows.map((r) => ({
      clock: r.startClock,
      segment: r.name,
      prompt: (PROMPT_TEMPLATES[r.kind] || PROMPT_TEMPLATES.content)(r, plan),
    }));
  }

  // ---------- moderation wordlist (starter — review before use) ----------
  const WORDLIST = [
    { category: 'Spam & links', terms: ['http://', 'https://', 'www.', 'bit.ly', 'tinyurl', 'free followers', 'free subscribers', 'buy views', 'cheap subs', 'check bio link'] },
    { category: 'Crypto & money scams', terms: ['free crypto', 'double your money', 'guaranteed profit', 'send btc', 'whatsapp me', 'telegram me', 'dm me for', 'investment opportunity', 'forex signals', 'passive income'] },
    { category: 'Self-promo', terms: ['sub4sub', 'sub 4 sub', 'check my channel', 'subscribe to me', 'follow me back', 'visit my profile'] },
    { category: 'Harassment & slurs (expand for your community)', terms: ['kys', 'kill yourself', 'go die', '[add slur variants your community sees]', '[add targeted-harassment phrases]'] },
  ];
  function exportWordlist(list) {
    const src = list || WORDLIST;
    const lines = ['# Livestream moderation wordlist — starter list, review before use'];
    for (const group of src) {
      lines.push('', '# Category: ' + group.category);
      for (const term of group.terms) lines.push(String(term).trim());
    }
    return lines.join('\n') + '\n';
  }
  function parseWordlistExport(text) {
    const groups = [];
    let current = null;
    for (const raw of String(text || '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('# Category:')) {
        current = { category: line.slice('# Category:'.length).trim(), terms: [] };
        groups.push(current);
      } else if (!line.startsWith('#')) {
        if (!current) { current = { category: 'Uncategorised', terms: [] }; groups.push(current); }
        current.terms.push(line);
      }
    }
    return groups;
  }

  function buildChecklist(plan) {
    const items = [
      { id: 'audio', label: 'Audio test: speak at normal volume, check levels peak around −12 to −6 dB, no clipping', group: 'Tech' },
      { id: 'camera', label: 'Camera framing + lighting checked; background tidy, nothing private on screen', group: 'Tech' },
      { id: 'backup', label: 'Backup recording running locally (not only the platform copy)', group: 'Tech' },
      { id: 'net', label: 'Connection checked; wired if possible, upload speed noted', group: 'Tech' },
      { id: 'mod', label: 'Moderator assigned and present; wordlist loaded in chat tools', group: 'Chat' },
      { id: 'pinned', label: 'First pinned message ready to post at go-live', group: 'Chat' },
      { id: 'slowmode', label: 'Slow mode / followers-only setting decided for busy segments', group: 'Chat' },
      { id: 'title', label: 'Stream title + description pasted; chapters match the run of show', group: 'Content' },
      { id: 'water', label: 'Water within reach; bathroom break segment planned', group: 'Content' },
    ];
    if ((plan.guests || []).filter(Boolean).length) {
      items.push({ id: 'guest', label: 'Guest link sent, guest audio checked, backup contact agreed if the call drops', group: 'Guests' });
    }
    if (plan.sponsor) {
      items.push({ id: 'sponsor', label: 'Sponsor slot timed in the run of show; paid-promotion disclosure set on the stream', group: 'Sponsor' });
    }
    items.push({ id: 'recap', label: 'After: save the chat log, run the clip miner, post the recap while it is fresh', group: 'After' });
    return items;
  }

  function buildRunbook(plan) {
    const ros = buildRunOfShow(plan);
    return {
      runOfShow: ros,
      titlePack: buildTitlePack(plan, ros),
      pinnedPrompts: buildPinnedPrompts(plan, ros),
      wordlist: WORDLIST,
      wordlistExport: exportWordlist(),
      checklist: buildChecklist(plan),
    };
  }

  // ---------- B) chat parsing ----------
  // Accepts: "HH:MM:SS user: message" | "MM:SS user: message" | CSV "timestamp,user,message" (header optional)
  function parseChatLog(text) {
    const messages = [];
    let skipped = 0;
    const lines = String(text || '').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      if (/^timestamp\s*,\s*user\s*,\s*message$/i.test(line)) continue; // CSV header
      let parsed = null;
      const colon = line.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s+([^:]{1,60}):\s*(.+)$/);
      if (colon) {
        const t = parseTimestamp(colon[1]);
        if (t != null) parsed = { t, user: colon[2].trim(), text: colon[3].trim() };
      }
      if (!parsed && line.includes(',')) {
        const firstComma = line.indexOf(',');
        const secondComma = line.indexOf(',', firstComma + 1);
        if (secondComma > firstComma) {
          const t = parseTimestamp(line.slice(0, firstComma));
          const user = line.slice(firstComma + 1, secondComma).trim();
          const msg = line.slice(secondComma + 1).trim().replace(/^"|"$/g, '');
          if (t != null && user && msg) parsed = { t, user, text: msg };
        }
      }
      if (parsed && parsed.text) messages.push(parsed);
      else skipped++;
    }
    messages.sort((a, b) => a.t - b.t);
    return { messages, skipped, total: messages.length };
  }

  // ---------- B) moment scoring ----------
  const HYPE_WORDS = ['clip', 'wow', 'amazing', 'insane', 'incredible', 'no way', 'lets go', "let's go", 'pog', 'huge', 'fire', 'unbelievable', 'shocking', 'finally', 'yes!!', 'omg'];
  function capsRatio(text) {
    const letters = text.replace(/[^A-Za-z]/g, '');
    if (letters.length < 4) return 0;
    const caps = letters.replace(/[^A-Z]/g, '').length;
    return caps / letters.length;
  }
  function emojiCount(text) {
    const m = text.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu);
    return m ? m.length : 0;
  }
  function isHype(text) {
    const lower = ' ' + text.toLowerCase() + ' ';
    if (capsRatio(text) >= 0.6) return true;
    if (emojiCount(text) >= 3) return true;
    return HYPE_WORDS.some((w) => lower.includes(w));
  }
  function isQuestion(text) { return text.includes('?'); }

  // Sliding 90s windows, 30s step. Score = 2*velocityRatio + 0.6*questions + 0.5*hypeHits.
  // Candidate threshold: velocityRatio >= 1.8 AND count >= 8. Non-max suppression radius 120s.
  const WINDOW_SEC = 90, STEP_SEC = 30, MIN_RATIO = 1.8, MIN_COUNT = 8, SUPPRESS_SEC = 120;
  function scoreMoments(messages, opts) {
    const o = opts || {};
    const topN = o.topN || 6;
    if (!messages || messages.length < MIN_COUNT) {
      return { candidates: [], baselinePerMin: 0, windows: [], honest: 'not-enough-chat' };
    }
    const start = messages[0].t, end = messages[messages.length - 1].t;
    const spanMin = Math.max((end - start) / 60, WINDOW_SEC / 60);
    const baselinePerMin = messages.length / spanMin;
    const windows = [];
    for (let ws = start; ws <= end; ws += STEP_SEC) {
      const inWin = messages.filter((m) => m.t >= ws && m.t < ws + WINDOW_SEC);
      const count = inWin.length;
      const questions = inWin.filter((m) => isQuestion(m.text)).length;
      const hype = inWin.filter((m) => isHype(m.text)).length;
      const perMin = count / (WINDOW_SEC / 60);
      const ratio = baselinePerMin > 0 ? perMin / baselinePerMin : 0;
      const score = 2 * ratio + 0.6 * questions + 0.5 * hype;
      windows.push({ start: ws, end: ws + WINDOW_SEC, count, questions, hype, perMin, ratio, score, sample: inWin.slice(0, 3) });
    }
    const eligible = windows.filter((w) => w.ratio >= MIN_RATIO && w.count >= MIN_COUNT).sort((a, b) => b.score - a.score);
    const picked = [];
    for (const w of eligible) {
      if (picked.some((p) => Math.abs(p.start - w.start) < SUPPRESS_SEC)) continue;
      picked.push(w);
      if (picked.length >= topN) break;
    }
    const candidates = picked.map((w, i) => ({
      rank: i + 1,
      start: w.start,
      timestamp: fmtClock(w.start),
      clipStart: fmtClock(Math.max(0, w.start - 15)),
      clipEnd: fmtClock(w.start + 60),
      score: Math.round(w.score * 10) / 10,
      count: w.count,
      questions: w.questions,
      hype: w.hype,
      ratio: Math.round(w.ratio * 10) / 10,
      reason: 'chat velocity ' + (Math.round(w.ratio * 10) / 10) + '× baseline, ' + w.questions + ' questions and ' + w.hype + ' hype messages in 90s',
      title: suggestTitle(w),
      hook: suggestHook(w),
      sample: w.sample.map((m) => m.user + ': ' + m.text),
    }));
    return {
      candidates,
      baselinePerMin: Math.round(baselinePerMin * 100) / 100,
      windows,
      honest: candidates.length ? 'ok' : 'no-strong-moments',
    };
  }
  function suggestTitle(w) {
    const q = w.sample.find((m) => isQuestion(m.text));
    if (q) {
      const cleaned = q.text.replace(/\?+$/, '').trim();
      return 'Chat asked: "' + cleaned.slice(0, 60) + (cleaned.length > 60 ? '…' : '') + '"';
    }
    if (w.hype >= 3) return 'The moment chat lost it (' + fmtClock(w.start) + ')';
    return 'Stream highlight at ' + fmtClock(w.start);
  }
  function suggestHook(w) {
    if (w.questions >= 3) return 'Open on the question chat kept asking — answer it in the first 3 seconds.';
    if (w.hype >= 3) return 'Open on the reveal that triggered the reaction; keep the chat burst on screen.';
    return 'Open mid-moment, then rewind 10 seconds for context.';
  }

  function buildRecap(plan, result, nextStream) {
    const title = (plan && (plan.titleDraft || plan.topic)) || 'Live stream';
    const lines = ['Thanks to everyone who joined "' + title + '" live! 🙏', ''];
    if (result && result.candidates && result.candidates.length) {
      lines.push('Top moments from chat:');
      for (const c of result.candidates.slice(0, 3)) {
        lines.push('• ' + c.timestamp + ' — ' + c.title);
      }
      lines.push('', 'Clips from these moments are on the way — which one should go first?');
    } else {
      lines.push('A steady stream — no single chat spike stood out, so we will pick highlights from the recording instead.');
    }
    lines.push('', nextStream ? 'Next stream: ' + nextStream : 'Next stream: [add date + topic here]');
    lines.push('Missed it? The full replay is up — chapters are in the description.');
    return lines.join('\n');
  }

  return {
    fmtClock, fmtClockShort, parseTimestamp,
    buildRunOfShow, buildTitlePack, buildPinnedPrompts, buildChecklist, buildRunbook,
    WORDLIST, exportWordlist, parseWordlistExport,
    parseChatLog, scoreMoments, buildRecap,
    isHype, isQuestion, capsRatio, emojiCount,
    WINDOW_SEC, STEP_SEC, MIN_RATIO, MIN_COUNT,
  };
});
