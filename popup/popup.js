/* XWordRadar - Popup controller. */
(function () {
  'use strict';

  var state = null;
  var lang = 'en';
  var selected = ['banned', 'sensitive', 'extreme'];
  var wordsCache = null;
  var matcherCache = null;
  var lastReport = null;

  function $(id) { return document.getElementById(id); }
  function t(key, params) { return XWordI18n.t(lang, key, params); }
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text !== 'undefined' && text !== null) node.textContent = String(text);
    return node;
  }
  function send(msg) {
    return new Promise(function (resolve) {
      try { chrome.runtime.sendMessage(msg, resolve); }
      catch (e) { resolve({ ok: false, error: String(e) }); }
    });
  }

  function applyI18n() {
    document.querySelectorAll('[data-i18n]').forEach(function (node) {
      node.textContent = t(node.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (node) {
      node.setAttribute('placeholder', t(node.getAttribute('data-i18n-placeholder')));
    });
    $('scanBtn').textContent = t('scanButton');
    $('textScanBtn').textContent = t('runTextCheck');
    $('syncBtn').textContent = t('syncNow');
    $('tabPage').textContent = t('pageCheck');
    $('tabText').textContent = t('textCheck');
    $('bannerSyncBtn').textContent = t('bannerAction');
  }

  function renderBanner() {
    var banner = $('firstRunBanner');
    var last = state && state.lastSync;
    var counts = (state && state.counts) || {};
    var count = counts.total || Object.keys(counts).reduce(function (sum, k) { return sum + (Number(counts[k]) || 0); }, 0);
    var msg = '';
    if (!last || !last.at) msg = t('firstRunHint', { count: count });
    else if (!last.okCount) msg = t('syncRetryHint', { count: count });
    banner.hidden = !msg;
    if (msg) $('bannerText').textContent = msg;
  }

  function renderLibraries() {
    var list = $('libraryList');
    list.textContent = '';
    XWordSources.LIBRARIES.forEach(function (lib) {
      var label = document.createElement('label');
      label.className = 'lib-card' + (selected.indexOf(lib.id) !== -1 ? ' checked' : '');
      var input = document.createElement('input');
      input.type = 'checkbox';
      input.value = lib.id;
      input.checked = selected.indexOf(lib.id) !== -1;
      input.addEventListener('change', function () {
        selected = Array.prototype.slice.call(list.querySelectorAll('input:checked')).map(function (i) { return i.value; });
        label.classList.toggle('checked', input.checked);
        send({ type: 'SET_SETTING', key: 'selectedLibraries', value: selected });
      });
      var dot = document.createElement('span');
      dot.className = 'lib-dot';
      dot.style.background = lib.color;
      var name = document.createElement('span');
      name.className = 'lib-name';
      name.textContent = lang === 'zh' ? lib.zh : lib.en;
      var count = document.createElement('span');
      count.className = 'lib-count';
      var n = state && state.counts ? state.counts[lib.id] : 0;
      count.textContent = t('wordsCount', { count: n });
      label.appendChild(input);
      label.appendChild(dot);
      label.appendChild(name);
      label.appendChild(count);
      list.appendChild(label);
    });
  }

  function copyText(text, btn) {
    var done = function () {
      if (!btn) return;
      var old = btn.textContent;
      btn.textContent = t('copied');
      setTimeout(function () { btn.textContent = old; }, 1200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
    done();
  }

  function setStatus(message, kind) {
    var box = $('statusBox');
    if (!message) { box.hidden = true; return; }
    box.hidden = false;
    box.className = 'status-box' + (kind ? ' ' + kind : '');
    box.textContent = message;
  }

  function renderGrouped(container, grouped, total) {
    container.textContent = '';
    var unique = 0;
    XWordSources.LIBRARIES.forEach(function (lib) {
      var g = grouped && grouped[lib.id];
      if (!g || !g.words || !g.words.length) return;
      unique += g.words.length;
      var section = document.createElement('div');
      section.className = 'result-group';
      var head = document.createElement('div');
      head.className = 'group-head';
      var dot = document.createElement('span');
      dot.className = 'lib-dot';
      dot.style.background = lib.color;
      head.appendChild(dot);
      head.appendChild(document.createTextNode(lang === 'zh' ? lib.zh : lib.en));
      var cnt = document.createElement('span');
      cnt.className = 'group-count';
      cnt.textContent = t('occurrences', { count: g.total });
      head.appendChild(cnt);
      section.appendChild(head);
      g.words.forEach(function (item) {
        var card = document.createElement('div');
        card.className = 'hit';
        var top = document.createElement('div');
        top.className = 'hit-top';
        var word = document.createElement('span');
        word.className = 'hit-word';
        word.textContent = item.word;
        var cat = document.createElement('span');
        cat.className = 'hit-cat';
        cat.textContent = item.category || '';
        var c = document.createElement('span');
        c.className = 'hit-count';
        c.textContent = '×' + item.count;
        top.appendChild(word);
        top.appendChild(cat);
        top.appendChild(c);
        card.appendChild(top);
        if (item.snippets && item.snippets[0]) {
          var sn = document.createElement('div');
          sn.className = 'hit-snippet';
          sn.textContent = item.snippets[0];
          card.appendChild(sn);
        }
        var sugg = XWordSources.suggestReplacement(
          item.word, lib.id,
          state && state.customReplacements,
          state && state.replacements
        );
        var sBox = el('div', 'suggestion' + (sugg.source === 'fallback' ? ' fallback' : ''));
        sBox.appendChild(el('span', 'suggestion-label', t('suggestion') + ':'));
        sBox.appendChild(el('span', 'suggestion-text', sugg.suggestion));
        var copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'copy-chip';
        copy.textContent = t('copy');
        copy.addEventListener('click', function () { copyText(sugg.suggestion, copy); });
        sBox.appendChild(copy);
        card.appendChild(sBox);
        section.appendChild(card);
      });
      container.appendChild(section);
    });
    if (!total) {
      var empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = t('noHits');
      container.appendChild(empty);
    }
    return unique;
  }

  function renderSyncStatus() {
    var last = state && state.lastSync;
    var text = last && last.at
      ? t('lastSync', { time: new Date(last.at).toLocaleString() })
      : t('neverSync');
    if (state && state.seedVersion) text += ' · v' + state.seedVersion;
    $('syncStatus').textContent = text;
  }

  function refreshState() {
    return send({ type: 'GET_STATE' }).then(function (result) {
      if (result.error) throw new Error(result.error);
      state = result;
      lang = state.localeMode === 'auto' ? state.detectedLanguage : state.localeMode;
      selected = Array.isArray(state.selectedLibraries) && state.selectedLibraries.length
        ? state.selectedLibraries : ['banned', 'sensitive', 'extreme'];
      applyI18n();
      renderLibraries();
      renderSyncStatus();
      renderBanner();
    });
  }

  function getMatcher() {
    if (matcherCache) return Promise.resolve(matcherCache);
    return send({ type: 'GET_WORDS', libraries: selected }).then(function (words) {
      if (words.error) throw new Error(words.error);
      wordsCache = words;
      matcherCache = XWordMatcher.buildIndex(words, { allowlist: (state && state.allowlist) || [] });
      return matcherCache;
    });
  }

  function runPageScan() {
    if (!selected.length) {
      setStatus(t('noneSelected'), 'warn');
      return;
    }
    var btn = $('scanBtn');
    btn.disabled = true;
    setStatus('');
    chrome.tabs.query({ active: true, currentWindow: true }).then(function (tabs) {
      var tab = tabs && tabs[0];
      if (!tab || typeof tab.id !== 'number') {
        setStatus(t('restrictedPage'), 'warn');
        btn.disabled = false;
        return;
      }
      if (!/^https?:\/\//i.test(tab.url || '')) {
        setStatus(t('restrictedPage'), 'warn');
        renderGrouped($('results'), {}, 0);
        $('resultMeta').textContent = '';
        btn.disabled = false;
        return;
      }
      var doHighlight = !!$('highlightCheck').checked;
      return send({
        type: 'SCAN_PAGE',
        tabId: tab.id,
        payload: { libraries: selected, lang: lang, highlight: doHighlight, showPanel: false }
      }).then(function (res) {
        btn.disabled = false;
        if (res && res.ok) {
          var total = res.stats ? res.stats.total : 0;
          var unique = renderGrouped($('results'), res.grouped, total);
          lastReport = res.grouped;
          $('resultMeta').textContent = total ? t('hitsSummary', { total: total, words: unique }) : '';
          var msg = t('pageScanned');
          if (state && state.allowlist && state.allowlist.length) msg += ' · ' + t('allowlistNote');
          if (res.stats && res.stats.truncated) msg += ' · ' + t('truncated', { limit: res.stats.scannedChars });
          if (doHighlight && total > 0 && !res.highlighted) setStatus(msg + ' · ' + t('highlightFailed'), 'warn');
          else setStatus(msg, '');
        } else {
          var baseMsg = res && res.restricted ? t('restrictedPage') : t('scanFailed');
          setStatus(baseMsg + (res && res.error ? ' (' + res.error + ')' : ''), 'error');
          renderGrouped($('results'), {}, 0);
          $('resultMeta').textContent = '';
        }
      });
    }).catch(function (e) {
      btn.disabled = false;
      setStatus(t('scanFailed') + ' (' + (e && e.message ? e.message : String(e)) + ')', 'error');
    });
  }

  function runTextScan() {
    var text = $('textInput').value || '';
    if (!selected.length) {
      $('textResultMeta').textContent = t('noneSelected');
      return;
    }
    getMatcher().then(function (matcher) {
      var matches = XWordMatcher.scan(text, matcher);
      var grouped = XWordMatcher.summarize(text, matches);
      var unique = renderGrouped($('textResults'), grouped, matches.length);
      lastReport = grouped;
      $('textResultMeta').textContent = matches.length
        ? t('hitsSummary', { total: matches.length, words: unique })
        : '';
    });
  }

  function switchTab(name) {
    $('pagePane').hidden = name !== 'page';
    $('textPane').hidden = name !== 'text';
    $('tabPage').classList.toggle('active', name === 'page');
    $('tabText').classList.toggle('active', name === 'text');
  }

  function runSync() {
    var btn = $('syncBtn');
    var bannerBtn = $('bannerSyncBtn');
    btn.disabled = true;
    bannerBtn.disabled = true;
    btn.textContent = t('syncing');
    if (!$('firstRunBanner').hidden) $('bannerText').textContent = t('syncing');
    send({ type: 'SYNC_SOURCES' }).then(function (res) {
      btn.disabled = false;
      bannerBtn.disabled = false;
      btn.textContent = t('syncNow');
      wordsCache = null;
      matcherCache = null;
      if (res.error || (res.failCount && !res.okCount)) {
        setStatus(t('syncFailed'), 'error');
      } else {
        setStatus(t('synced'), '');
      }
      return refreshState();
    }).catch(function () {
      btn.disabled = false;
      bannerBtn.disabled = false;
      btn.textContent = t('syncNow');
      setStatus(t('syncFailed'), 'error');
      renderBanner();
    });
  }

  function bindEvents() {
    $('scanBtn').addEventListener('click', runPageScan);
    $('textScanBtn').addEventListener('click', runTextScan);
    $('tabPage').addEventListener('click', function () { switchTab('page'); });
    $('tabText').addEventListener('click', function () { switchTab('text'); });
    $('optionsBtn').addEventListener('click', function () { send({ type: 'OPEN_OPTIONS' }); });
    $('copyReportBtn').addEventListener('click', function (e) {
      if (!lastReport) return;
      var lines = ['XWordRadar ' + t('results')];
      XWordSources.LIBRARIES.forEach(function (lib) {
        var g = lastReport[lib.id];
        if (!g || !g.words.length) return;
        lines.push('[' + (lang === 'zh' ? lib.zh : lib.en) + '] ' + t('occurrences', { count: g.total }));
        g.words.forEach(function (item) {
          var s = XWordSources.suggestReplacement(item.word, lib.id, state && state.customReplacements, state && state.replacements);
          lines.push('  ' + item.word + ' ×' + item.count + ' (' + item.category + ') -> ' + t('suggestion') + ': ' + s.suggestion);
        });
      });
      copyText(lines.join('\n'), e.target);
    });
    $('syncBtn').addEventListener('click', runSync);
    $('bannerSyncBtn').addEventListener('click', runSync);
  }

  bindEvents();
  refreshState().catch(function (err) {
    lang = 'en';
    applyI18n();
    setStatus(String(err.message || err), 'error');
  });
})();
