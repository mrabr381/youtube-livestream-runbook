// UI wiring for the runbook demo. All logic lives in runbook.js.
(function () {
  'use strict';
  const R = window.Runbook;
  const $ = (id) => document.getElementById(id);
  const KINDS = ['content', 'guest', 'qa', 'sponsor', 'cta', 'break'];

  let plan = JSON.parse(JSON.stringify(window.SAMPLE_PLAN));
  let lastResult = null;

  // ---------- tabs ----------
  function showTab(which) {
    $('view-pre').classList.toggle('hidden', which !== 'pre');
    $('view-post').classList.toggle('hidden', which !== 'post');
    $('tab-pre').classList.toggle('active', which === 'pre');
    $('tab-post').classList.toggle('active', which === 'post');
  }
  $('tab-pre').addEventListener('click', () => showTab('pre'));
  $('tab-post').addEventListener('click', () => showTab('post'));

  // ---------- plan form ----------
  function fillForm() {
    $('f-topic').value = plan.topic || '';
    $('f-title').value = plan.titleDraft || '';
    $('f-planned').value = plan.plannedMinutes || 60;
    $('f-guests').value = (plan.guests || []).join(', ');
    $('f-sponsor').value = plan.sponsor || '';
    $('f-cta').value = plan.cta || '';
    renderSegments();
  }
  function renderSegments() {
    const wrap = $('segments');
    wrap.innerHTML = '';
    plan.segments.forEach((seg, i) => {
      const row = document.createElement('div');
      row.className = 'seg';
      const name = document.createElement('input');
      name.value = seg.name; name.setAttribute('aria-label', 'Segment name');
      name.addEventListener('input', () => { plan.segments[i].name = name.value; renderRunbook(); });
      const mins = document.createElement('input');
      mins.type = 'number'; mins.min = '0'; mins.step = '1'; mins.value = seg.minutes;
      mins.setAttribute('aria-label', 'Segment minutes');
      mins.addEventListener('input', () => { plan.segments[i].minutes = Number(mins.value) || 0; renderRunbook(); });
      const kind = document.createElement('select');
      kind.setAttribute('aria-label', 'Segment kind');
      KINDS.forEach((k) => { const o = document.createElement('option'); o.value = k; o.textContent = k; kind.appendChild(o); });
      kind.value = seg.kind || 'content';
      kind.addEventListener('change', () => { plan.segments[i].kind = kind.value; renderRunbook(); });
      const del = document.createElement('button');
      del.className = 'btn-danger'; del.textContent = '✕'; del.title = 'Remove segment';
      del.addEventListener('click', () => { plan.segments.splice(i, 1); renderSegments(); renderRunbook(); });
      row.append(name, mins, kind, del);
      wrap.appendChild(row);
    });
  }
  ['f-topic', 'f-title', 'f-planned', 'f-guests', 'f-sponsor', 'f-cta'].forEach((id) => {
    $(id).addEventListener('input', () => {
      plan.topic = $('f-topic').value;
      plan.titleDraft = $('f-title').value;
      plan.plannedMinutes = Number($('f-planned').value) || 0;
      plan.guests = $('f-guests').value.split(',').map((s) => s.trim()).filter(Boolean);
      plan.sponsor = $('f-sponsor').value.trim();
      plan.cta = $('f-cta').value.trim();
      renderRunbook();
    });
  });
  $('add-seg').addEventListener('click', () => {
    plan.segments.push({ name: 'New segment', minutes: 5, kind: 'content' });
    renderSegments(); renderRunbook();
  });
  $('load-sample-plan').addEventListener('click', () => {
    plan = JSON.parse(JSON.stringify(window.SAMPLE_PLAN));
    fillForm(); renderRunbook(); renderRecap();
  });

  // ---------- runbook render ----------
  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function renderRunbook() {
    const rb = R.buildRunbook(plan);
    const ros = rb.runOfShow;
    const status = $('ros-status');
    status.className = 'ros-status ros-' + (ros.status === 'over' ? 'over' : ros.status === 'under' ? 'under' : 'exact');
    status.textContent =
      ros.status === 'over' ? '⚠ Segments total ' + ros.totalMinutes + ' min — ' + ros.overBy + ' min over your planned ' + ros.plannedMinutes + ' min. Trim before going live.'
      : ros.status === 'under' ? 'Segments total ' + ros.totalMinutes + ' min — ' + Math.abs(ros.overBy) + ' min spare in your planned ' + ros.plannedMinutes + ' min. Add buffer or a longer Q&A.'
      : '✓ Segments total ' + ros.totalMinutes + ' min — exactly your planned ' + ros.plannedMinutes + ' min. Stream ends at ' + ros.endClock + '.';
    $('ros-body').innerHTML = ros.rows.map((r) =>
      '<tr><td class="clock">' + r.startClock + '–' + r.endClock + '</td><td>' + esc(r.name) + '</td><td><span class="kind kind-' + r.kind + '">' + r.kind + '</span></td><td>' + r.minutes + ' min</td></tr>'
    ).join('');
    $('titles-box').textContent = rb.titlePack.titles.map((t, i) => (i + 1) + '. ' + t).join('\n');
    $('desc-box').textContent = rb.titlePack.description;
    $('prompts').innerHTML = rb.pinnedPrompts.map((p) =>
      '<div class="prompt"><span class="when">' + p.clock + '</span> · ' + esc(p.segment) + '<br>' + esc(p.prompt) + '</div>'
    ).join('');
    $('checklist').innerHTML = rb.checklist.map((c) =>
      '<li><input type="checkbox" data-check="' + c.id + '"> <strong>' + esc(c.group) + ':</strong> ' + esc(c.label) + '</li>'
    ).join('');
    document.querySelectorAll('[data-check]').forEach((box) => {
      box.addEventListener('change', () => box.closest('li').classList.toggle('done', box.checked));
    });
    $('wordlist').innerHTML = rb.wordlist.map((g) =>
      '<div class="wl-cat">' + esc(g.category) + '</div><div class="wl-terms">' + g.terms.map((t) => '<span>' + esc(t) + '</span>').join('') + '</div>'
    ).join('');
  }
  $('copy-desc').addEventListener('click', () => copyText($('desc-box').textContent, $('copy-desc')));
  $('copy-wordlist').addEventListener('click', () => copyText(R.exportWordlist(), $('copy-wordlist')));
  $('download-wordlist').addEventListener('click', () => {
    const blob = new Blob([R.exportWordlist()], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'moderation-wordlist.txt'; a.click();
    URL.revokeObjectURL(a.href);
  });
  function copyText(text, btn) {
    const done = () => { const old = btn.textContent; btn.textContent = 'Copied ✓'; setTimeout(() => { btn.textContent = old; }, 1600); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done);
    else done();
  }

  // ---------- clip miner ----------
  function flatChatText() {
    const lines = [];
    for (let i = 0; i < 180; i++) lines.push(R.fmtClock(i * 30) + ' Viewer' + (i % 7) + ': steady message number ' + (i + 1));
    return lines.join('\n');
  }
  function mine() {
    const parsed = R.parseChatLog($('chatlog').value);
    $('parse-info').textContent = 'Parsed ' + parsed.total + ' messages' + (parsed.skipped ? ' · ' + parsed.skipped + ' malformed lines skipped' : '') + '.';
    lastResult = R.scoreMoments(parsed.messages);
    renderMoments();
    renderRecap();
  }
  function renderMoments() {
    const wrap = $('moments');
    if (!lastResult || lastResult.honest === 'not-enough-chat') {
      $('mine-summary').textContent = '';
      wrap.innerHTML = '<div class="honest"><strong>Not enough chat to mine.</strong> Paste a longer chat log (at least a few dozen messages) and try again.</div>';
      return;
    }
    $('mine-summary').textContent = 'Baseline chat velocity: ' + lastResult.baselinePerMin + ' messages/min across the stream. Top ' + lastResult.candidates.length + ' candidate(s) below — heuristic ranking, watch each moment before clipping.';
    if (!lastResult.candidates.length) {
      wrap.innerHTML = '<div class="honest"><strong>No strong moments found.</strong> Chat stayed near its baseline the whole stream — no 90-second window reached 1.8× baseline velocity. That usually means a steady stream rather than a broken tool: pick highlights from the recording (your own notes, laughs, reveals) instead of forcing a clip from flat chat.</div>';
      return;
    }
    wrap.innerHTML = lastResult.candidates.map((c) =>
      '<div class="moment' + (c.rank === 1 ? ' top' : '') + '">' +
        '<div class="m-head"><span class="rank">#' + c.rank + '</span><span class="m-ts">' + c.timestamp + '</span><span class="m-score">score ' + c.score + '</span></div>' +
        '<h3>' + esc(c.title) + '</h3>' +
        '<p><strong>Why:</strong> ' + esc(c.reason) + '.</p>' +
        '<div class="m-stats"><span>' + c.ratio + '× baseline velocity</span><span>' + c.count + ' msgs / 90s</span><span>' + c.questions + ' questions</span><span>' + c.hype + ' hype</span><span>suggested clip ' + c.clipStart + '–' + c.clipEnd + '</span></div>' +
        '<p><strong>Hook:</strong> ' + esc(c.hook) + '</p>' +
        (c.sample.length ? '<div class="m-sample">' + c.sample.map(esc).join('\n') + '</div>' : '') +
      '</div>'
    ).join('');
  }
  function renderRecap() {
    $('recap-box').textContent = R.buildRecap(plan, lastResult, $('f-next').value.trim());
  }
  $('mine').addEventListener('click', mine);
  $('load-sample-chat').addEventListener('click', () => { $('chatlog').value = window.SAMPLE_CHATLOG; mine(); });
  $('load-flat-chat').addEventListener('click', () => { $('chatlog').value = flatChatText(); mine(); });
  $('f-next').addEventListener('input', renderRecap);
  $('copy-recap').addEventListener('click', () => copyText($('recap-box').textContent, $('copy-recap')));

  // ---------- init: sample preloaded, both halves computed ----------
  fillForm();
  renderRunbook();
  $('chatlog').value = window.SAMPLE_CHATLOG;
  mine();
})();
