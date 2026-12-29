/* XWordRadar - IndexedDB persistence layer.
 * Separate object stores per word library, plus settings and meta.
 * Classic script: attaches to globalThis.XWordDB.
 */
(function (root) {
  'use strict';

  var DB_NAME = 'xwordradar';
  var DB_VERSION = 1;
  var WORD_STORES = ['banned_words', 'sensitive_words', 'extreme_words'];
  var LIB_TO_STORE = {
    banned: 'banned_words',
    sensitive: 'sensitive_words',
    extreme: 'extreme_words'
  };

  var dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (event) {
        var db = event.target.result;
        WORD_STORES.forEach(function (name) {
          if (!db.objectStoreNames.contains(name)) {
            var store = db.createObjectStore(name, { keyPath: 'word' });
            store.createIndex('by_category', 'category', { unique: false });
            store.createIndex('by_origin', 'origin', { unique: false });
            store.createIndex('by_source', 'source', { unique: false });
          }
        });
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB open failed')); };
      req.onblocked = function () { reject(new Error('IndexedDB blocked by another tab')); };
    });
    return dbPromise;
  }

  function txDone(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('IndexedDB transaction failed')); };
      tx.onabort = function () { reject(tx.error || new Error('IndexedDB transaction aborted')); };
    });
  }

  function reqDone(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB request failed')); };
    });
  }

  function getSetting(key, fallback) {
    return open().then(function (db) {
      var tx = db.transaction('settings', 'readonly');
      return reqDone(tx.objectStore('settings').get(key));
    }).then(function (row) {
      return row && typeof row.value !== 'undefined' ? row.value : fallback;
    });
  }

  function setSetting(key, value) {
    return open().then(function (db) {
      var tx = db.transaction('settings', 'readwrite');
      tx.objectStore('settings').put({ key: key, value: value });
      return txDone(tx);
    }).then(function () { return value; });
  }

  function getMeta(key) {
    return open().then(function (db) {
      var tx = db.transaction('meta', 'readonly');
      return reqDone(tx.objectStore('meta').get(key));
    }).then(function (row) { return row ? row.value : null; });
  }

  function setMeta(key, value) {
    return open().then(function (db) {
      var tx = db.transaction('meta', 'readwrite');
      tx.objectStore('meta').put({ key: key, value: value });
      return txDone(tx);
    }).then(function () { return value; });
  }

  function getSeedData() {
    var url = (root.chrome && chrome.runtime && chrome.runtime.getURL)
      ? chrome.runtime.getURL('data/seed.json')
      : 'data/seed.json';
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error('Cannot load seed lexicon: HTTP ' + res.status);
      return res.json();
    });
  }

  function insertSeed(seed) {
    var now = Date.now();
    return open().then(function (db) {
      var tx = db.transaction(WORD_STORES.concat(['meta', 'settings']), 'readwrite');
      Object.keys(seed.libraries || {}).forEach(function (lib) {
        var storeName = LIB_TO_STORE[lib];
        if (!storeName) return;
        var store = tx.objectStore(storeName);
        var groups = seed.libraries[lib] || {};
        Object.keys(groups).forEach(function (category) {
          (groups[category] || []).forEach(function (word) {
            if (typeof word !== 'string' || !word.trim()) return;
            store.put({
              word: word.trim(),
              category: category,
              origin: 'seed',
              source: 'builtin',
              updatedAt: now
            });
          });
        });
      });
      tx.objectStore('meta').put({ key: 'seedVersion', value: seed.version });
      tx.objectStore('meta').put({ key: 'sources', value: seed.sources || [] });
      tx.objectStore('meta').put({ key: 'seededAt', value: now });
      var settingsStore = tx.objectStore('settings');
      settingsStore.put({ key: 'selectedLibraries', value: ['banned', 'sensitive', 'extreme'] });
      settingsStore.put({ key: 'sources', value: root.XWordSources ? root.XWordSources.DEFAULT_SOURCES : [] });
      return txDone(tx);
    });
  }

  function initAndSeed(force) {
    return open().then(function () {
      return Promise.all([getMeta('seededAt'), getSeedData()]);
    }).then(function (result) {
      if (!result[0] || force) return insertSeed(result[1]);
      return null;
    });
  }

  function getWords(libraries) {
    var libs = Array.isArray(libraries) && libraries.length
      ? libraries.filter(function (l) { return !!LIB_TO_STORE[l]; })
      : Object.keys(LIB_TO_STORE);
    return open().then(function (db) {
      var tx = db.transaction(libs.map(function (l) { return LIB_TO_STORE[l]; }), 'readonly');
      return Promise.all(libs.map(function (lib) {
        return reqDone(tx.objectStore(LIB_TO_STORE[lib]).getAll()).then(function (rows) {
          return [lib, rows || []];
        });
      })).then(function (pairs) {
        var result = {};
        pairs.forEach(function (pair) { result[pair[0]] = pair[1]; });
        return result;
      });
    });
  }

  function getCounts() {
    return getWords(Object.keys(LIB_TO_STORE)).then(function (all) {
      var counts = {};
      Object.keys(all).forEach(function (lib) {
        counts[lib] = all[lib].length;
      });
      counts.total = Object.keys(counts).reduce(function (sum, k) { return sum + counts[k]; }, 0);
      return counts;
    });
  }

  function addCustomWord(library, word, category) {
    var storeName = LIB_TO_STORE[library];
    if (!storeName) return Promise.reject(new Error('Unknown library: ' + library));
    var clean = root.XWordSources ? root.XWordSources.sanitizeWord(word) : String(word || '').trim();
    if (!clean) return Promise.reject(new Error('Invalid word'));
    return open().then(function (db) {
      var tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put({
        word: clean,
        category: category || '自定义词',
        origin: 'custom',
        source: 'user',
        updatedAt: Date.now()
      });
      return txDone(tx);
    }).then(function () { return clean; });
  }

  function bulkAddWords(library, words, category, origin) {
    var storeName = LIB_TO_STORE[library];
    if (!storeName) return Promise.reject(new Error('Unknown library: ' + library));
    var now = Date.now();
    return open().then(function (db) {
      var tx = db.transaction(storeName, 'readwrite');
      var store = tx.objectStore(storeName);
      (words || []).forEach(function (word) {
        var clean = root.XWordSources ? root.XWordSources.sanitizeWord(word) : String(word || '').trim();
        if (!clean) return;
        store.put({
          word: clean,
          category: category || '本地导入',
          origin: origin || 'custom',
          source: origin === 'remote' ? 'import' : 'user',
          updatedAt: now
        });
      });
      return txDone(tx);
    }).then(function () { return (words || []).length; });
  }

  function deleteWord(library, word) {
    var storeName = LIB_TO_STORE[library];
    if (!storeName) return Promise.reject(new Error('Unknown library: ' + library));
    return open().then(function (db) {
      var tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(word);
      return txDone(tx);
    });
  }

  function replaceRemoteWords(library, sourceId, words, category) {
    var storeName = LIB_TO_STORE[library];
    if (!storeName) return Promise.reject(new Error('Unknown library: ' + library));
    var now = Date.now();
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, 'readwrite');
        var store = tx.objectStore(storeName);
        var cursorReq = store.openCursor();
        cursorReq.onsuccess = function (event) {
          var cursor = event.target.result;
          if (cursor) {
            var row = cursor.value;
            if (row.origin === 'remote' && row.source === sourceId) cursor.delete();
            cursor.continue();
          } else {
            words.forEach(function (item) {
              var word = typeof item === 'string' ? item : item && item.word;
              var itemCategory = (typeof item === 'object' && item && item.category) || category || '在线同步';
              if (!word) return;
              store.put({
                word: word,
                category: itemCategory,
                origin: 'remote',
                source: sourceId,
                updatedAt: now
              });
            });
          }
        };
        cursorReq.onerror = function () { reject(cursorReq.error); };
        tx.oncomplete = function () { resolve(words.length); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error); };
      });
    });
  }

  function clearRemoteBySource(sourceId) {
    return open().then(function (db) {
      return Promise.all(WORD_STORES.map(function (storeName) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(storeName, 'readwrite');
          var store = tx.objectStore(storeName);
          var req = store.openCursor();
          req.onsuccess = function (event) {
            var cursor = event.target.result;
            if (cursor) {
              if (cursor.value.origin === 'remote' && cursor.value.source === sourceId) cursor.delete();
              cursor.continue();
            }
          };
          tx.oncomplete = resolve;
          tx.onerror = function () { reject(tx.error); };
        });
      }));
    });
  }

  function resetLibrary(library) {
    var storeName = LIB_TO_STORE[library];
    if (!storeName) return Promise.reject(new Error('Unknown library: ' + library));
    return getSeedData().then(function (seed) {
      var groups = (seed.libraries && seed.libraries[library]) || {};
      var now = Date.now();
      return open().then(function (db) {
        var tx = db.transaction(storeName, 'readwrite');
        var store = tx.objectStore(storeName);
        store.clear();
        Object.keys(groups).forEach(function (category) {
          (groups[category] || []).forEach(function (word) {
            store.put({ word: word, category: category, origin: 'seed', source: 'builtin', updatedAt: now });
          });
        });
        return txDone(tx);
      });
    });
  }

  root.XWordDB = {
    DB_NAME: DB_NAME,
    LIB_TO_STORE: LIB_TO_STORE,
    open: open,
    getSetting: getSetting,
    setSetting: setSetting,
    getMeta: getMeta,
    setMeta: setMeta,
    initAndSeed: initAndSeed,
    getWords: getWords,
    getCounts: getCounts,
    addCustomWord: addCustomWord,
    bulkAddWords: bulkAddWords,
    deleteWord: deleteWord,
    replaceRemoteWords: replaceRemoteWords,
    clearRemoteBySource: clearRemoteBySource,
    resetLibrary: resetLibrary
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
