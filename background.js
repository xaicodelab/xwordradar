/* XWordRadar - MV3 service worker: seeding, online lexicon sync, messaging. */
(function () {
  'use strict';

  if (typeof importScripts === 'function') {
    importScripts('data/sources.js', 'lib/db.js', 'lib/i18n.js');
  }

  function syncOneSource(source) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 12000) : null;
    var options = { cache: 'no-store' };
    if (controller) options.signal = controller.signal;

    return fetch(source.url, options).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then(function (text) {
      var format = source.format || 'lines';
      var words = XWordSources.parseWords(text, format, source.sections);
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
        XWordI18n.detectLanguage()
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
        detectedLanguage: data[8]
      };
    });
  }

  function scanTab(tabId, payload) {
    var libs = Array.isArray(payload.libraries) && payload.libraries.length
      ? payload.libraries
      : ['banned', 'sensitive', 'extreme'];

    return XWordDB.initAndSeed(false)
      .then(function () { return XWordDB.getWords(libs); })
      .then(function (wordsByLib) {
        return chrome.scripting.insertCSS({ target: { tabId: tabId }, files: ['highlight.css'] })
          .catch(function () { /* CSS may already be present */ })
          .then(function () {
            return chrome.scripting.executeScript({
              target: { tabId: tabId },
              files: ['data/sources.js', 'lib/matcher.js', 'content.js']
            });
          })
          .then(function () {
            return chrome.tabs.sendMessage(tabId, {
              type: 'SCAN',
              payload: {
                libraries: libs,
                lang: payload.lang === 'zh' ? 'zh' : 'en',
                wordsByLib: wordsByLib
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

  chrome.runtime.onInstalled.addListener(function () {
    XWordDB.initAndSeed(true).catch(function (err) {
      console.error('[XWordRadar] Seeding failed', err);
    });
  });

  chrome.runtime.onStartup.addListener(function () {
    XWordDB.initAndSeed(false).catch(function (err) {
      console.error('[XWordRadar] Init failed', err);
    });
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
