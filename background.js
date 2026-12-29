/* XWordRadar - MV3 service worker: seeding, online lexicon sync, messaging. */
(function () {
  'use strict';

  if (typeof importScripts === 'function') {
    importScripts('data/sources.js', 'lib/db.js', 'lib/i18n.js');
  }

  var curatedReplacementsPromise = null;
  function getCuratedReplacements() {
    if (!curatedReplacementsPromise) {
      curatedReplacementsPromise = fetch(chrome.runtime.getURL('data/replacements.json'))
        .then(function (res) { return res.ok ? res.json() : {}; })
        .catch(function () { return {}; });
    }
    return curatedReplacementsPromise;
  }

  function syncOneSource(source) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 15000) : null;
    var options = { cache: 'no-store' };
    if (controller) options.signal = controller.signal;

    return fetch(source.url, options).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then(function (text) {
      if (source.library === 'allowlist') {
        var allow = XWordSources.parseAllowlist(text);
        if (!allow.length) throw new Error('No usable allowlist entries');
        return XWordDB.setSetting('allowlist', allow).then(function () {
          return { id: source.id, name: source.name, library: 'allowlist', ok: true, count: allow.length };
        });
      }
      var words = XWordSources.parseWords(text, source.format || 'lines', source);
      if (!words.length) throw new Error('No usable terms parsed');
      return XWordDB.clearRemoteBySource(source.id).then(function () {
        return XWordDB.replaceRemoteWords(source.library, source.id, words, source.category || '在线同步');
      }).then(function () {
        return { id: source.id, name: source.name, library: source.library, ok: true, count: words.length };
      });
    }).catch(function (err) {
      return { id: source.id, name: source.name, library: source.library, ok: false, error: err && err.message ? err.message : String(err) };
    }).then(function (result) {
      if (timer) clearTimeout(timer);
      return result;
    });
  }

  function syncSources() {
    return Promise.all([
      XWordDB.getSetting('sources', XWordSources.DEFAULT_SOURCES),
      XWordDB.initAndSeed(false)
    ]).then(function (values) {
      var sources = (values[0] || []).filter(function (s) { return s.enabled && s.url && s.library; });
      if (!sources.length) return { results: [], syncedAt: null, okCount: 0, failCount: 0 };
      return Promise.all(sources.map(syncOneSource)).then(function (results) {
        var syncedAt = Date.now();
        var okCount = results.filter(function (r) { return r.ok; }).length;
        return XWordDB.setSetting('lastSync', { at: syncedAt, okCount: okCount, failCount: results.length - okCount })
          .then(function () {
            return { results: results, syncedAt: syncedAt, okCount: okCount, failCount: results.length - okCount };
          });
      });
    });
  }

  function getState() {
    return XWordDB.initAndSeed(false).then(function () {
      return Promise.all([
        XWordDB.getCounts(),
        XWordDB.getSetting('selectedLibraries', ['banned', 'sensitive', 'extreme']),
        XWordDB.getSetting('sources', XWordSources.DEFAULT_SOURCES),
        XWordDB.getSetting('lastSync', null),
        XWordDB.getMeta('seededAt'),
        XWordDB.getMeta('seedVersion'),
        XWordDB.getMeta('sources'),
        XWordDB.getSetting('localeMode', 'auto'),
        XWordI18n.detectLanguage(),
        XWordDB.getSetting('allowlist', []),
        XWordDB.getSetting('customReplacements', {}),
        getCuratedReplacements()
      ]);
    }).then(function (data) {
      return {
        counts: data[0],
        selectedLibraries: data[1],
        sources: data[2],
        lastSync: data[3],
        seededAt: data[4],
        seedVersion: data[5],
        seedSources: data[6],
        localeMode: data[7],
        detectedLanguage: data[8],
        allowlist: data[9],
        customReplacements: data[10],
        replacements: data[11]
      };
    });
  }

  function scanTab(tabId, payload) {
    var libs = Array.isArray(payload.libraries) && payload.libraries.length
      ? payload.libraries
      : ['banned', 'sensitive', 'extreme'];

    return XWordDB.initAndSeed(false)
      .then(function () {
        return Promise.all([XWordDB.getWords(libs), XWordDB.getSetting('allowlist', [])]);
      })
      .then(function (values) {
        var wordsByLib = values[0];
        var allowlist = values[1] || [];
        var needsStyle = payload.highlight !== false;
        var inject = needsStyle
          ? chrome.scripting.insertCSS({ target: { tabId: tabId }, files: ['highlight.css'] }).catch(function () {})
          : Promise.resolve();
        return inject.then(function () {
          return chrome.scripting.executeScript({
            target: { tabId: tabId },
            files: ['data/sources.js', 'lib/matcher.js', 'content.js']
          });
        }).then(function () {
          return chrome.tabs.sendMessage(tabId, {
            type: 'SCAN',
            payload: {
              libraries: libs,
              lang: payload.lang === 'zh' ? 'zh' : 'en',
              wordsByLib: wordsByLib,
              allowlist: allowlist,
              highlight: payload.highlight !== false,
              showPanel: !!payload.showPanel
            }
          });
        });
      })
      .catch(function (err) {
        return {
          ok: false,
          restricted: true,
          error: err && err.message ? err.message : String(err)
        };
      });
  }

  function setBadge(total) {
    if (!chrome.action || !chrome.action.setBadgeText) return;
    var text = total > 0 ? (total > 99 ? '99+' : String(total)) : 'OK';
    try {
      chrome.action.setBadgeText({ text: text });
      chrome.action.setBadgeBackgroundColor({ color: total > 0 ? '#e11d48' : '#16a34a' });
      setTimeout(function () {
        try { chrome.action.setBadgeText({ text: '' }); } catch (e) { /* ignore */ }
      }, 20000);
    } catch (e) { /* ignore */ }
  }

  function mergeDefaultSources() {
    return XWordDB.getSetting('sources', null).then(function (stored) {
      if (!Array.isArray(stored)) {
        return XWordDB.setSetting('sources', XWordSources.DEFAULT_SOURCES);
      }
      var byId = Object.create(null);
      stored.forEach(function (s) { if (s && s.id) byId[s.id] = s; });
      var merged = XWordSources.DEFAULT_SOURCES.map(function (def) {
        var old = byId[def.id];
        delete byId[def.id];
        if (!old) return def;
        return Object.assign({}, def, {
          enabled: typeof old.enabled === 'boolean' ? old.enabled : def.enabled,
          url: old.url || def.url
        });
      });
      Object.keys(byId).forEach(function (id) { merged.push(byId[id]); });
      return XWordDB.setSetting('sources', merged);
    });
  }

  // Auto-sync online lexicons on install, and refresh at most once per 24h on startup.
  function autoSyncIfDue(force) {
    return XWordDB.initAndSeed(!!force)
      .then(mergeDefaultSources)
      .then(function () { return XWordDB.getSetting('lastSync', null); })
      .then(function (last) {
        var stale = !last || !last.at || (Date.now() - last.at) > 24 * 60 * 60 * 1000;
        if (!stale) return null;
        return syncSources();
      }).catch(function (err) {
        console.warn('[XWordRadar] Auto sync skipped:', err && err.message ? err.message : err);
        return null;
      });
  }

  chrome.runtime.onInstalled.addListener(function () {
    autoSyncIfDue(true);
  });

  chrome.runtime.onStartup.addListener(function () {
    autoSyncIfDue(false);
  });

  chrome.runtime.onMessage.addListener(function (message, sender, respond) {
    if (!message || typeof message.type !== 'string') return false;
    switch (message.type) {
      case 'GET_STATE':
        getState().then(respond).catch(function (e) { respond({ error: String(e) }); });
        return true;
      case 'GET_WORDS':
        XWordDB.initAndSeed(false)
          .then(function () { return XWordDB.getWords(message.libraries); })
          .then(respond)
          .catch(function (e) { respond({ error: String(e) }); });
        return true;
      case 'SET_SETTING':
        XWordDB.setSetting(message.key, message.value).then(respond).catch(function (e) { respond({ error: String(e) }); });
        return true;
      case 'SET_REPLACEMENT':
        XWordDB.getSetting('customReplacements', {}).then(function (map) {
          var next = Object.assign({}, map || {});
          var word = String(message.word || '').trim();
          if (!word) delete next[word];
          else if (message.value) next[word] = String(message.value).trim();
          else delete next[word];
          return XWordDB.setSetting('customReplacements', next).then(function () { return next; });
        }).then(respond).catch(function (e) { respond({ error: String(e) }); });
        return true;
      case 'SYNC_SOURCES':
        syncSources().then(respond).catch(function (e) { respond({ error: String(e) }); });
        return true;
      case 'SCAN_PAGE':
        scanTab(message.tabId, message.payload || {}).then(respond).catch(function (e) {
          respond({ ok: false, error: String(e) });
        });
        return true;
      case 'REQUEST_RESCAN':
        if (!sender.tab || typeof sender.tab.id !== 'number') {
          respond({ ok: false });
          return false;
        }
        Promise.all([
          XWordDB.getSetting('selectedLibraries', ['banned', 'sensitive', 'extreme']),
          XWordI18n.detectLanguage()
        ]).then(function (values) {
          return scanTab(sender.tab.id, { libraries: values[0], lang: values[1] });
        }).then(respond).catch(function (e) { respond({ ok: false, error: String(e) }); });
        return true;
      case 'SCAN_RESULT_SUMMARY':
        setBadge(Number(message.total) || 0);
        respond({ ok: true });
        return true;
      case 'OPEN_OPTIONS':
        chrome.runtime.openOptionsPage();
        respond({ ok: true });
        return true;
      default:
        return false;
    }
  });
})();
