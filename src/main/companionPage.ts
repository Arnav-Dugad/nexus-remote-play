/**
 * The phone companion page: one self-contained HTML file (no external scripts, fonts or styles).
 * Text from the app is only ever set with textContent, never as HTML.
 */
export function companionPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0b0b0b">
<title>Arnav Xbox Streaming</title>
<style>
  :root { color-scheme: dark; --bg: #0b0b0b; --card: #161616; --line: rgba(255,255,255,.08); --text: #f2f2f2; --text2: #b5b5b5; --text3: #8a8a8a; --accent: #3ad36b; --warn: #f5c451; --bad: #ff6b6b; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.4 "Segoe UI", system-ui, -apple-system, Roboto, sans-serif; padding: max(16px, env(safe-area-inset-top)) 16px max(24px, env(safe-area-inset-bottom)); }
  header { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .art { width: 64px; height: 64px; border-radius: 12px; background: #262626 center/cover; flex: none; display: grid; place-items: center; font-weight: 800; font-size: 26px; color: var(--text3); }
  h1 { font-size: 20px; margin: 0; letter-spacing: -.01em; }
  .sub { color: var(--text2); font-size: 13px; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--text3); margin-right: 6px; vertical-align: middle; }
  .dot.live { background: var(--accent); box-shadow: 0 0 0 4px rgba(58,211,107,.18); }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .tile { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 14px; }
  .tile b { display: block; font-size: 28px; font-weight: 700; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
  .tile b small { font-size: 13px; font-weight: 500; color: var(--text2); margin-left: 3px; }
  .tile span { color: var(--text3); font-size: 12px; text-transform: uppercase; letter-spacing: .05em; }
  .bar { height: 6px; border-radius: 3px; background: rgba(255,255,255,.1); overflow: hidden; margin-top: 8px; }
  .bar i { display: block; height: 100%; background: var(--accent); transition: width .6s; }
  section { margin-top: 18px; }
  h2 { font-size: 15px; margin: 0 0 8px; display: flex; justify-content: space-between; align-items: baseline; }
  h2 span { color: var(--text3); font-weight: 500; font-size: 13px; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  li { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; }
  li strong { display: flex; justify-content: space-between; gap: 8px; font-size: 14px; }
  li strong em { font-style: normal; color: var(--accent); font-size: 12.5px; white-space: nowrap; }
  li p { margin: 3px 0 0; color: var(--text2); font-size: 13px; }
  .rare { color: #c9a2ff; font-size: 12px; margin-top: 4px; }
  .empty { text-align: center; color: var(--text2); padding: 48px 12px; }
  .empty b { display: block; color: var(--text); font-size: 18px; margin-bottom: 6px; }
  footer { margin-top: 22px; color: var(--text3); font-size: 11.5px; text-align: center; }
  .warn b { color: var(--warn); }
</style>
</head>
<body>
<header>
  <div class="art" id="art">X</div>
  <div>
    <h1 id="title">Arnav Xbox Streaming</h1>
    <div class="sub"><span class="dot" id="dot"></span><span id="status">Connecting…</span></div>
  </div>
</header>
<main id="main"></main>
<footer>Second screen · updates every second · works while this phone is on the same Wi-Fi as your PC</footer>
<script>
(function () {
  var key = new URLSearchParams(location.search).get('k') || '';
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function tile(label, value, unit, extra) {
    var t = el('div', 'tile'); var b = el('b', null, value); if (unit) b.appendChild(el('small', null, unit));
    t.appendChild(b); t.appendChild(el('span', null, label)); if (extra) t.appendChild(extra); return t;
  }
  function clock(ms) { var s = Math.max(0, Math.floor(ms / 1000)); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ' h ' : '') + m + ' min'; }
  var failures = 0;
  function render(d) {
    var main = $('main'); main.textContent = '';
    $('dot').className = 'dot' + (d.streaming ? ' live' : '');
    if (!d.streaming) {
      $('title').textContent = 'Arnav Xbox Streaming'; $('status').textContent = 'Not streaming';
      $('art').style.backgroundImage = ''; $('art').textContent = 'X';
      var e = el('div', 'empty'); e.appendChild(el('b', null, 'Nothing streaming right now')); e.appendChild(document.createTextNode('Start a stream on your PC and this page fills in by itself.')); main.appendChild(e); return;
    }
    $('title').textContent = d.title || 'Streaming';
    $('status').textContent = [d.consoleName, d.startedAt ? clock(d.now - d.startedAt) : null].filter(Boolean).join(' · ');
    if (d.art && /^https:\\/\\//.test(d.art)) { $('art').style.backgroundImage = 'url("' + d.art.replace(/"/g, '') + '")'; $('art').textContent = ''; } else { $('art').style.backgroundImage = ''; $('art').textContent = (d.title || 'X').slice(0, 1); }
    var s = d.stats || {};
    var g = el('div', 'grid');
    g.appendChild(tile('Latency', s.rttMs == null ? '–' : String(Math.round(s.rttMs)), 'ms'));
    g.appendChild(tile('Frame rate', String(Math.round(s.fps || 0)), 'fps'));
    g.appendChild(tile('Resolution', s.resolution || '–'));
    g.appendChild(tile('Bitrate', ((s.bitrateKbps || 0) / 1000).toFixed(1), 'Mb/s'));
    main.appendChild(g);
    if (s.stability != null) {
      var bar = el('div', 'bar'); var i = el('i'); i.style.width = Math.max(0, Math.min(100, s.stability)) + '%'; bar.appendChild(i);
      var st = tile('Stability', String(Math.round(s.stability)), '/ 100', bar); st.style.marginTop = '10px';
      if (s.lossPct > 1) st.className += ' warn';
      main.appendChild(st);
    }
    var a = d.achievements;
    if (a && a.total) {
      var sec = el('section'); var h = el('h2', null, 'Next achievements'); h.appendChild(el('span', null, a.earned + ' / ' + a.total + ' unlocked')); sec.appendChild(h);
      var ul = el('ul');
      a.next.forEach(function (x) {
        var li = el('li'); var t = el('strong', null, x.name); t.appendChild(el('em', null, x.gamerscore + ' G')); li.appendChild(t);
        li.appendChild(el('p', null, x.description));
        if (x.rarity != null) li.appendChild(el('div', 'rare', x.rarity < 5 ? 'Rare · ' + x.rarity + '% have it' : x.rarity + '% have it'));
        ul.appendChild(li);
      });
      sec.appendChild(ul); main.appendChild(sec);
    }
  }
  function tick() {
    fetch('/api/state?k=' + encodeURIComponent(key), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { failures = 0; render(d); }).catch(function () {
      if (++failures >= 3) { $('dot').className = 'dot'; $('status').textContent = "Can't reach your PC. Is the app open and this phone on the same Wi-Fi?"; }
    }).then(function () { setTimeout(tick, 1000); });
  }
  tick();
})();
</script>
</body>
</html>`
}
