/* XWordRadar - on-demand injected content script: highlight matches + floating report. */
(function () {
  'use strict';

  if (window.__XWORD_RADAR_INJECTED__) return;
  window.__XWORD_RADAR_INJECTED__ = true;

  var MAX_TEXT_CHARS = 1500000;
  var MAX_MARKS = 2500;
  var SKIP_TAGS = /^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG|MATH|IFRAME|OBJECT|EMBED|HEAD|META|LINK)$/;
  var panelHost = null;
  var shadow = null;
  var currentLang = 'en';

  var PANEL_CSS = [
    ':host{all:initial;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}',
    '.wrap{position:fixed;right:18px;bottom:18px;width:360px;max-width:calc(100vw - 24px);max-height:70vh;display:flex;flex-direction:column;',
    'background:#ffffff;color:#1e293b;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 18px 48px rgba(15,23,42,.22);overflow:hidden;font-size:13px;line-height:1.5;z-index:2147483646;}',
    '.head{display:flex;align-items:center;gap:8px;padding:12px 14px;background:linear-gradient(135deg,#0f172a,#1e293b);color:#fff;}',
    '.logo{width:10px;height:10px;border-radius:50%;background:#38bdf8;box-shadow:0 0 0 4px rgba(56,189,248,.22);flex:none;}',
    '.title{font-weight:700;font-size:14px;letter-spacing:.2px;flex:1;}',
    '.badge{background:#e11d48;color:#fff;border-radius:999px;padding:1px 8px;font-size:11px;font-weight:700;}',
    '.btn{border:none;background:transparent;color:inherit;cursor:pointer;font-size:16px;line-height:1;padding:2px 5px;border-radius:5px;}',
    '.btn:hover{background:rgba(255,255,255,.15);}',
    '.status{padding:8px 14px;background:#f8fafc;border-bottom:1px solid #e2e8f0;color:#475569;font-size:11.5px;}',
    '.body{overflow:auto;padding:10px 12px;flex:1;}',
    '.lib{margin-bottom:12px;}',
    '.lib-head{display:flex;align-items:center;gap:6px;font-weight:700;font-size:12.5px;margin-bottom:6px;padding-bottom:4px;border-bottom:1px dashed #e2e8f0;}',
    '.dot{width:8px;height:8px;border-radius:50%;flex:none;}',
    '.lib-count{margin-left:auto;color:#64748b;font-weight:600;font-size:11px;}',
    '.word-row{display:block;width:100%;text-align:left;border:1px solid transparent;background:transparent;border-radius:7px;padding:5px 7px;margin:2px 0;cursor:pointer;color:#0f172a;font:inherit;}',
    '.word-row:hover{background:#f1f5f9;border-color:#e2e8f0;}',
    '.word-top{display:flex;align-items:center;gap:6px;}',
    '.word{font-weight:600;}',
    '.cat{font-size:10px;color:#64748b;background:#f1f5f9;border-radius:4px;padding:0 5px;}',
    '.cnt{margin-left:auto;font-size:11px;color:#64748b;}',
    '.snippet{font-size:11px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;}',
    '.empty{color:#64748b;text-align:center;padding:18px 8px;font-size:12.5px;}',
    '.foot{display:flex;align-items:center;gap:8px;padding:9px 12px;background:#f8fafc;border-top:1px solid #e2e8f0;}',
    '.foot-btn{border:1px solid #cbd5e1;background:#fff;color:#334155;border-radius:6px;padding:4px 9px;cursor:pointer;font-size:11.5px;font-weight:600;}',
    '.foot-btn:hover{background:#e2e8f0;}',
    '.foot-note{flex:1;font-size:10px;color:#94a3b8;text-align:right;}'
  ].join('');

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text !== 'undefined' && text !== null) node.textContent = String(text);
    return node;
  }

  function tr(key, params) {
    var strings = {
      zh: {
        title: '检测结果',
        disclaimer: '仅供参考，请自行核验',
        clear: '清除高亮',
        rescan: '重新检测',
        noHits: '未检测到所选词库中的风险词汇',
        scanned: '已扫描 {chars} 字符，命中 {total} 处',
        truncated: '（内容较大，仅扫描前 {chars} 字符）',
        hits: '{n} 处'
      },
      en: {
        title: 'Scan Results',
        disclaimer: 'Advisory only — verify yourself',
        clear: 'Clear',
        rescan: 'Re-scan',
        noHits: 'No flagged terms found',
        scanned: 'Scanned {chars} chars · {total} matches',
        truncated: '(truncated at {chars} chars)',
        hits: '{n} hits'
      }
    };
    var s = (strings[currentLang] || strings.en)[key] || key;
    if (params) {
      Object.keys(params).forEach(function (k) {
        s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), String(params[k]));
      });
    }
    return s;
  }

  function isSkippable(textNode) {
    var parent = textNode.parentElement;
    if (!parent) return true;
    if (SKIP_TAGS.test(parent.tagName)) return true;
    if (parent.closest && parent.closest('.xwr-mark, #xword-radar-panel, [data-xwr-ignore], [contenteditable="true"], [contenteditable=""]')) {
      return true;
    }
    return false;
  }

  function clearHighlights() {
    var marks = document.querySelectorAll('mark.xwr-mark');
    for (var i = 0; i < marks.length; i++) {
      var mark = marks[i];
      var parent = mark.parentNode;
      if (!parent) continue;
      parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
      if (parent.normalize) parent.normalize();
    }
  }

  function removePanel() {
    if (panelHost && panelHost.parentNode) panelHost.parentNode.removeChild(panelHost);
    panelHost = null;
    shadow = null;
  }

  function ensurePanel() {
    if (panelHost && shadow) return shadow;
    panelHost = document.createElement('div');
    panelHost.id = 'xword-radar-panel';
    panelHost.setAttribute('data-xwr-ignore', '');
    shadow = panelHost.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<style>' + PANEL_CSS + '</style><div class="wrap"></div>';
    (document.body || document.documentElement).appendChild(panelHost);
    return shadow;
  }

  function flashWord(word) {
    var marks = document.querySelectorAll('mark.xwr-mark[data-xwr-word]');
    for (var i = 0; i < marks.length; i++) {
      if (marks[i].getAttribute('data-xwr-word') === word) {
        marks[i].scrollIntoView({ behavior: 'smooth', block: 'center' });
        marks[i].classList.add('xwr-flash');
        (function (m) {
          setTimeout(function () { m.classList.remove('xwr-flash'); }, 1600);
        })(marks[i]);
        return;
      }
    }
  }

  function renderPanel(payload, grouped, stats) {
    var root = ensurePanel();
    var wrap = root.querySelector('.wrap');
    wrap.textContent = '';
    var total = stats.total;

    var head = el('div', 'head');
    head.appendChild(el('span', 'logo'));
    head.appendChild(el('span', 'title', 'XWordRadar · ' + tr('title')));
    head.appendChild(el('span', 'badge', total > 99 ? '99+' : String(total)));
    var close = el('button', 'btn', '×');
    close.title = 'Close';
    close.addEventListener('click', function (e) { e.stopPropagation(); removePanel(); });
    head.appendChild(close);
    wrap.appendChild(head);

    var status = el('div', 'status', tr('scanned', { chars: stats.scannedChars, total: total }));
    if (stats.truncated) status.appendChild(document.createTextNode(' ' + tr('truncated', { chars: stats.scannedChars })));
    wrap.appendChild(status);

    var body = el('div', 'body');
    if (!total) {
      body.appendChild(el('div', 'empty', tr('noHits')));
    } else {
      var libs = window.XWordSources ? window.XWordSources.LIBRARIES : [];
      libs.forEach(function (lib) {
        var group = grouped[lib.id];
        if (!group || !group.words.length) return;
        var section = el('div', 'lib');
        var libHead = el('div', 'lib-head');
        var dot = el('span', 'dot');
        dot.style.background = lib.color;
        libHead.appendChild(dot);
        libHead.appendChild(el('span', '', currentLang === 'zh' ? lib.zh : lib.en));
        libHead.appendChild(el('span', 'lib-count', tr('hits', { n: group.total })));
        section.appendChild(libHead);
        group.words.forEach(function (item) {
          var row = el('button', 'word-row');
          row.type = 'button';
          var top = el('div', 'word-top');
          top.appendChild(el('span', 'word', item.word));
          top.appendChild(el('span', 'cat', item.category));
          top.appendChild(el('span', 'cnt', '×' + item.count));
          row.appendChild(top);
          if (item.snippets && item.snippets.length) row.appendChild(el('div', 'snippet', item.snippets[0]));
          row.addEventListener('click', function () { flashWord(item.word); });
          section.appendChild(row);
        });
        body.appendChild(section);
      });
    }
    wrap.appendChild(body);

    var foot = el('div', 'foot');
    var clearBtn = el('button', 'foot-btn', tr('clear'));
    clearBtn.type = 'button';
    clearBtn.addEventListener('click', function () { clearHighlights(); removePanel(); });
    foot.appendChild(clearBtn);
    var rescanBtn = el('button', 'foot-btn', tr('rescan'));
    rescanBtn.type = 'button';
    rescanBtn.addEventListener('click', function () {
      chrome.runtime.sendMessage({ type: 'REQUEST_RESCAN', tabId: null }, function () {});
    });
    foot.appendChild(rescanBtn);
    foot.appendChild(el('span', 'foot-note', tr('disclaimer')));
    wrap.appendChild(foot);
  }

  function buildSummary(matches) {
    var grouped = { banned: { total: 0, words: [] }, sensitive: { total: 0, words: [] }, extreme: { total: 0, words: [] } };
    var byKey = Object.create(null);
    matches.forEach(function (m) {
      if (!grouped[m.library]) grouped[m.library] = { total: 0, words: [] };
      grouped[m.library].total++;
      var key = m.library + '\u0000' + m.word;
      if (!byKey[key]) {
        byKey[key] = { word: m.word, category: m.category, count: 0, snippets: [] };
        grouped[m.library].words.push(byKey[key]);
      }
      byKey[key].count++;
      if (byKey[key].snippets.length < 3) {
        var s = Math.max(0, m.start - 18);
        var e = Math.min(m.text.length, m.end + 18);
        byKey[key].snippets.push((s ? '…' : '') + m.text.slice(s, e).replace(/\s+/g, ' ') + (e < m.text.length ? '…' : ''));
      }
    });
    Object.keys(grouped).forEach(function (lib) {
      grouped[lib].words.sort(function (a, b) { return b.count - a.count || a.word.localeCompare(b.word); });
    });
    return grouped;
  }

  function handleScan(payload) {
    var doHighlight = payload.highlight !== false;
    if (doHighlight) clearHighlights();
    currentLang = payload.lang === 'zh' ? 'zh' : 'en';
    var wordsByLib = payload.wordsByLib || {};
    var automaton = window.XWordMatcher.buildIndex(wordsByLib, { allowlist: payload.allowlist || [] });
    var summary = { banned: { total: 0, words: [] }, sensitive: { total: 0, words: [] }, extreme: { total: 0, words: [] } };
    var stats = { scannedChars: 0, truncated: false, total: 0, marks: 0 };

    if (!document.body) {
      return { ok: true, highlighted: false, stats: stats, grouped: summary, reason: 'no-body' };
    }

    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    var n;
    while ((n = walker.nextNode())) {
      if (n.nodeValue && n.nodeValue.trim() && !isSkippable(n)) nodes.push(n);
    }

    var allMatches = [];
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (stats.scannedChars >= MAX_TEXT_CHARS || stats.marks >= MAX_MARKS) {
        stats.truncated = true;
        break;
      }
      var text = node.nodeValue;
      var matches = window.XWordMatcher.scan(text, automaton);
      if (!matches.length) {
        stats.scannedChars += text.length;
        continue;
      }
      var frag = doHighlight ? document.createDocumentFragment() : null;
      var cursor = 0;
      for (var j = 0; j < matches.length; j++) {
        var m = matches[j];
        if (doHighlight) {
          if (m.start > cursor) frag.appendChild(document.createTextNode(text.slice(cursor, m.start)));
          var mark = document.createElement('mark');
          mark.className = 'xwr-mark xwr-mark--' + m.library;
          mark.setAttribute('data-xwr-word', m.word);
          mark.setAttribute('data-xwr-lib', m.library);
          var libMeta = window.XWordSources && window.XWordSources.LIBRARY_MAP[m.library];
          mark.title = (libMeta ? (currentLang === 'zh' ? libMeta.zh : libMeta.en) : m.library) + ' · ' + m.category;
          mark.textContent = text.slice(m.start, m.end);
          frag.appendChild(mark);
          stats.marks++;
        }
        allMatches.push({
          word: m.word,
          category: m.category,
          library: m.library,
          start: m.start,
          end: m.end,
          text: text
        });
      }
      if (doHighlight) {
        if (cursor < text.length) frag.appendChild(document.createTextNode(text.slice(cursor)));
        try {
          node.parentNode.replaceChild(frag, node);
        } catch (e) { /* node may have been detached by page script */ }
      }
      stats.scannedChars += text.length;
    }

    stats.total = allMatches.length;
    summary = buildSummary(allMatches);

    if (payload.showPanel) renderPanel(payload, summary, stats);
    chrome.runtime.sendMessage({ type: 'SCAN_RESULT_SUMMARY', total: stats.total }, function () {});
    return {
      ok: true,
      highlighted: stats.marks > 0,
      injected: true,
      stats: { scannedChars: stats.scannedChars, truncated: stats.truncated, total: stats.total },
      grouped: summary
    };
  }

  chrome.runtime.onMessage.addListener(function (message, sender, respond) {
    if (!message) return false;
    if (message.type === 'SCAN') {
      try {
        respond(handleScan(message.payload || {}));
      } catch (err) {
        respond({ ok: false, error: err && err.message ? err.message : String(err) });
      }
      return false;
    }
    if (message.type === 'CLEAR') {
      clearHighlights();
      removePanel();
      respond({ ok: true });
      return false;
    }
    return false;
  });
})();
