/* XWordRadar - Options / dictionary management controller. */
(function () {
  'use strict';

  var state = null;
  var lang = 'en';
  var activeLib = 'banned';
  var sources = [];
  var wordRows = [];

  function $(id) { return document.getElementById(id); }
  function t(key, params) { return XWordI18n.t(lang, key, params); }
  function send(msg) {
    return new Promise(function (resolve) {
      try { chrome.runtime.sendMessage(msg, resolve); }
      catch (e) { resolve({ error: String(e) }); }
    });
  }
  function el(tag, className, text) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (typeof text !== 'undefined') n.textContent = String(text);
    return n;
  }
  function libName(id) {
    if (id === 'allowlist') return lang === 'zh' ? '白名单 / 豁免' : 'Allowlist';
    var meta = XWordSources.LIBRARY_MAP[id];
    return meta ? (lang === 'zh' ? meta.zh : meta.en) : id;
  }

  function applyI18n() {
    document.querySelectorAll('[data-i18n]').forEach(function (node) {
      node.textContent = t(node.getAttribute('data-i18n'));
    });
  }

  function renderStats() {
    var box = $('stats');
    box.textContent = '';
    XWordSources.LIBRARIES.forEach(function (lib) {
      var card = el('div', 'stat');
      var label = el('div', 'stat-label');
      var dot = el('span', 'lib-dot');
      dot.style.background = lib.color;
      label.appendChild(dot);
      label.appendChild(document.createTextNode(libName(lib.id)));
      card.appendChild(label);
      card.appendChild(el('div', 'stat-value', state.counts ? state.counts[lib.id] : 0));
      card.appendChild(el('div', 'stat-sub', lang === 'zh' ? lib.descZh : lib.descEn));
      box.appendChild(card);
    });
    var totalCard = el('div', 'stat');
    totalCard.appendChild(el('div', 'stat-label', t('total')));
    totalCard.appendChild(el('div', 'stat-value', state.counts ? state.counts.total : 0));
    var last = state.lastSync && state.lastSync.at ? new Date(state.lastSync.at).toLocaleString() : t('neverSync');
    totalCard.appendChild(el('div', 'stat-sub', t('lastSync', { time: last })));
    box.appendChild(totalCard);
    $('statsMeta').textContent = 'IndexedDB · v' + (state.seedVersion || '-') +
      ' · 白名单 ' + ((state.allowlist || []).length) + ' 条' +
      ' · 内置替换建议 ' + Object.keys((state.replacements && state.replacements.exact) || {}).length + ' 条';
  }

  function renderReferences() {
    var list = $('referenceList');
    list.textContent = '';
    (state.seedSources || []).forEach(function (item) {
      list.appendChild(el('li', '', item));
    });
    list.appendChild(el('li', '', '词库版本 / Seed version: ' + (state.seedVersion || '-') +
      ' · IndexedDB stores: banned_words / sensitive_words / extreme_words'));
  }

  function renderLibTabs() {
    var tabs = $('libTabs');
    tabs.textContent = '';
    XWordSources.LIBRARIES.forEach(function (lib) {
      var btn = el('button', 'lib-tab' + (activeLib === lib.id ? ' active' : ''),
        libName(lib.id) + ' (' + (state.counts ? state.counts[lib.id] : 0) + ')');
      btn.type = 'button';
      btn.addEventListener('click', function () {
        activeLib = lib.id;
        renderLibTabs();
        loadWords();
      });
      tabs.appendChild(btn);
    });
  }

  function renderWordTable() {
    var q = ($('wordSearch').value || '').trim().toLowerCase();
    var filtered = q
      ? wordRows.filter(function (r) {
        return r.word.toLowerCase().indexOf(q) !== -1 || (r.category || '').toLowerCase().indexOf(q) !== -1;
      })
      : wordRows;
    var limit = 150;
    var tbody = $('wordRows');
    tbody.textContent = '';
    filtered.slice(0, limit).forEach(function (row) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', '', row.word));
      tr.appendChild(el('td', '', row.category || '-'));
      var origin = el('td');
      origin.appendChild(el('span', 'tag ' + (row.origin || 'seed'), row.origin || 'seed'));
      tr.appendChild(origin);
      var act = el('td');
      var del = el('button', 'btn tiny', t('delete'));
      del.type = 'button';
      del.addEventListener('click', function () {
        XWordDB.deleteWord(activeLib, row.word).then(loadWords).then(refreshState);
      });
      act.appendChild(del);
      tr.appendChild(act);
      tbody.appendChild(tr);
    });
    $('tableFoot').textContent = t('wordsCount', { count: filtered.length }) +
      (filtered.length > limit ? ' · 仅显示前 ' + limit + ' 条 / showing first ' + limit : '');
  }

  function loadWords() {
    return XWordDB.getWords([activeLib]).then(function (map) {
      wordRows = (map[activeLib] || []).slice().sort(function (a, b) {
        return (a.category || '').localeCompare(b.category || '') || a.word.localeCompare(b.word);
      });
      renderWordTable();
    });
  }

  function renderReplacements() {
    var tbody = $('replacementRows');
    tbody.textContent = '';
    var map = state.customReplacements || {};
    var keys = Object.keys(map).sort();
    $('replacementMeta').textContent = t('wordsCount', { count: keys.length });
    keys.forEach(function (word) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', '', word));
      tr.appendChild(el('td', '', map[word]));
      var act = el('td');
      var del = el('button', 'btn tiny', t('delete'));
      del.type = 'button';
      del.addEventListener('click', function () {
        send({ type: 'SET_REPLACEMENT', word: word, value: '' }).then(refreshState);
      });
      act.appendChild(del);
      tr.appendChild(act);
      tbody.appendChild(tr);
    });
  }

  function loadSources() {
    sources = (state.sources || []).slice();
    var tbody = $('sourceRows');
    tbody.textContent = '';
    sources.forEach(function (src, index) {
      var tr = document.createElement('tr');
      var cbCell = el('td');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!src.enabled;
      cb.addEventListener('change', function () {
        sources[index].enabled = cb.checked;
        saveSources();
      });
      cbCell.appendChild(cb);
      tr.appendChild(cbCell);
      tr.appendChild(el('td', '', src.name || src.id));
      tr.appendChild(el('td', '', libName(src.library)));
      tr.appendChild(el('td', '', src.format || 'lines'));
      tr.appendChild(el('td', 'url-cell', src.url));
      var act = el('td');
      var del = el('button', 'btn tiny', t('delete'));
      del.type = 'button';
      del.addEventListener('click', function () {
        XWordDB.clearRemoteBySource(src.id).then(function () {
          sources.splice(index, 1);
          return saveSources();
        }).then(refreshState).then(function () {
          renderSources();
        });
      });
      act.appendChild(del);
      tr.appendChild(act);
      tbody.appendChild(tr);
    });
  }

  function saveSources() {
    return send({ type: 'SET_SETTING', key: 'sources', value: sources }).then(function () {
      state.sources = sources;
    });
  }

  function refreshState() {
    return send({ type: 'GET_STATE' }).then(function (result) {
      if (result.error) throw new Error(result.error);
      state = result;
      lang = state.localeMode === 'auto' ? state.detectedLanguage : state.localeMode;
      $('localeSelect').value = state.localeMode || 'auto';
      applyI18n();
      renderStats();
      renderReferences();
      renderLibTabs();
      renderReplacements();
      return loadWords();
    }).then(function () {
      if (!sources.length) renderSources();
    });
  }

  function renderSources() {
    loadSources();
  }

  function doSync() {
    var buttons = [$('syncBtn'), $('syncTopBtn')];
    buttons.forEach(function (b) { b.disabled = true; });
    $('syncLog').hidden = false;
    $('syncLog').textContent = t('syncing');
    return send({ type: 'SYNC_SOURCES' }).then(function (res) {
      buttons.forEach(function (b) { b.disabled = false; });
      var log = $('syncLog');
      log.textContent = '';
      if (res.error) {
        log.appendChild(el('div', 'fail', t('syncFailed') + ': ' + res.error));
      } else {
        (res.results || []).forEach(function (r) {
          log.appendChild(el('div', r.ok ? 'ok' : 'fail',
            (r.ok ? '✓ ' : '✗ ') + (r.name || r.id) + ' → ' + libName(r.library) +
            (r.ok ? ' : +' + r.count : ' : ' + (r.error || 'failed'))));
        });
        if (!res.results.length) log.appendChild(el('div', '', 'No enabled sources.'));
      }
      return refreshState();
    }).catch(function (e) {
      buttons.forEach(function (b) { b.disabled = false; });
      $('syncLog').textContent = t('syncFailed') + ': ' + e.message;
    });
  }

  function bindEvents() {
    $('wordSearch').addEventListener('input', renderWordTable);
    $('localeSelect').addEventListener('change', function () {
      send({ type: 'SET_SETTING', key: 'localeMode', value: $('localeSelect').value })
        .then(refreshState);
    });
    $('addWordBtn').addEventListener('click', function () {
      var word = $('newWord').value.trim();
      if (!word) return;
      XWordDB.addCustomWord(activeLib, word, $('newCategory').value.trim() || '自定义词')
        .then(function () {
          $('newWord').value = '';
          return loadWords();
        }).then(refreshState).catch(function (e) {
          alert(e.message || String(e));
        });
    });
    $('resetLibBtn').addEventListener('click', function () {
      XWordDB.resetLibrary(activeLib).then(loadWords).then(refreshState);
    });
    $('importFile').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      file.text().then(function (text) {
        var format = /\.json$/i.test(file.name) ? 'json' : (/[,，;；]/.test(text) ? 'tokens' : 'lines');
        var words = XWordSources.parseWords(text, format).map(function (item) { return item.word; });
        return XWordDB.bulkAddWords(activeLib, words, '本地导入', 'custom').then(function () {
          alert(t('wordsCount', { count: words.length }));
          return loadWords();
        }).then(refreshState);
      }).catch(function (err) { alert(err.message || String(err)); });
      e.target.value = '';
    });
    $('addRepBtn').addEventListener('click', function () {
      var word = $('repWord').value.trim();
      var value = $('repValue').value.trim();
      if (!word || !value) return;
      send({ type: 'SET_REPLACEMENT', word: word, value: value }).then(function () {
        $('repWord').value = '';
        $('repValue').value = '';
        return refreshState();
      });
    });
    $('syncBtn').addEventListener('click', doSync);
    $('syncTopBtn').addEventListener('click', doSync);
    $('addSourceBtn').addEventListener('click', function () {
      var url = $('srcUrl').value.trim();
      var name = $('srcName').value.trim() || url;
      if (!/^https?:\/\//i.test(url)) {
        alert('Please enter a valid http(s) URL');
        return;
      }
      sources.push({
        id: 'custom-' + Date.now().toString(36),
        name: name,
        url: url,
        library: $('srcLibrary').value,
        category: $('srcCategory').value.trim() || '自定义在线词源',
        format: $('srcFormat').value,
        enabled: true
      });
      $('srcUrl').value = '';
      $('srcName').value = '';
      $('srcCategory').value = '';
      saveSources().then(function () {
        renderSources();
        refreshState();
      });
    });
  }

  bindEvents();
  XWordDB.initAndSeed(false).then(refreshState).then(renderSources).catch(function (e) {
    console.error('[XWordRadar] options init failed', e);
  });
})();
