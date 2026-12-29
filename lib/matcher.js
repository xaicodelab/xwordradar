/* XWordRadar - Aho-Corasick multi-pattern matcher with context exemptions.
 * Classic script: attaches to globalThis.XWordMatcher.
 */
(function (root) {
  'use strict';

  var ORIGIN_PRIORITY = { custom: 3, remote: 2, seed: 1 };
  var LIB_PRIORITY = { banned: 3, extreme: 2, sensitive: 1 };

  function lowerChar(ch) {
    var low = ch.toLowerCase();
    return low.length === 1 ? low : ch;
  }

  function buildIndex(libraryWords, options) {
    var allowlist = (options && options.allowlist) || [];
    var allowByFirst = Object.create(null);
    allowlist.forEach(function (phrase) {
      if (typeof phrase !== 'string' || phrase.length < 2) return;
      var c = lowerChar(phrase.charAt(0));
      if (!allowByFirst[c]) allowByFirst[c] = [];
      allowByFirst[c].push({ text: phrase.toLowerCase(), len: phrase.length });
    });
    Object.keys(allowByFirst).forEach(function (c) {
      allowByFirst[c].sort(function (a, b) { return b.len - a.len; });
    });

    var index = Object.create(null);
    Object.keys(libraryWords || {}).forEach(function (lib) {
      (libraryWords[lib] || []).forEach(function (entry) {
        var word = typeof entry === 'string' ? entry : entry && entry.word;
        if (!word) return;
        var key = String(word).toLowerCase();
        var category = (typeof entry === 'object' && entry.category) || '未分类';
        var origin = (typeof entry === 'object' && entry.origin) || 'seed';
        var existing = index[key];
        if (!existing) {
          index[key] = {
            word: word,
            key: key,
            category: category,
            origin: origin,
            libraries: [lib]
          };
        } else {
          if (existing.libraries.indexOf(lib) === -1) existing.libraries.push(lib);
          if (ORIGIN_PRIORITY[origin] > ORIGIN_PRIORITY[existing.origin]) {
            existing.origin = origin;
            existing.category = category;
            existing.word = word;
          }
          existing.libraries.sort(function (a, b) { return (LIB_PRIORITY[b] || 0) - (LIB_PRIORITY[a] || 0); });
        }
      });
    });

    var keys = Object.keys(index);
    var nodes = [{ next: Object.create(null), fail: 0, out: null }];
    keys.forEach(function (key) {
      var state = 0;
      for (var i = 0; i < key.length; i++) {
        var c = key.charAt(i);
        if (!nodes[state].next[c]) {
          nodes[state].next[c] = nodes.length;
          nodes.push({ next: Object.create(null), fail: 0, out: null });
        }
        state = nodes[state].next[c];
      }
      nodes[state].out = index[key];
    });

    var queue = [];
    Object.keys(nodes[0].next).forEach(function (c) {
      var next = nodes[0].next[c];
      nodes[next].fail = 0;
      queue.push(next);
    });
    for (var head = 0; head < queue.length; head++) {
      var cur = queue[head];
      var fail = nodes[cur].fail;
      Object.keys(nodes[cur].next).forEach(function (c) {
        var target = nodes[cur].next[c];
        var f = fail;
        while (f && !nodes[f].next[c]) f = nodes[f].fail;
        nodes[target].fail = nodes[f].next[c] || 0;
        queue.push(target);
      });
    }
    return { nodes: nodes, size: keys.length, allowByFirst: allowByFirst };
  }

  function isAllowlisted(str, start, end, automaton) {
    var byFirst = automaton.allowByFirst;
    if (!byFirst) return false;
    var first = lowerChar(str.charAt(start));
    var list = byFirst[first];
    if (!list) return false;
    for (var i = 0; i < list.length; i++) {
      var phrase = list[i];
      var candLen = end - start;
      if (candLen > phrase.len) continue;
      var maxShift = phrase.len - candLen;
      for (var shift = 0; shift <= maxShift; shift++) {
        var pStart = start - shift;
        if (pStart < 0) break;
        if (str.slice(pStart, pStart + phrase.len).toLowerCase() === phrase.text) return true;
      }
    }
    return false;
  }

  var BENIGN_NEXT = {
    '第一': /^[次天步个名回遍届季周月年印象时间反应感觉道]|^一(?:次|天|步)/,
    '绝对': /^(?:不行|不能|不会|不是|不要|不|没)/,
    '治愈': /^系/,
    '独家': /^(?:报道|采访|视角|新闻)/,
    '领先': /^一步/,
    '全面': /^(?:了解|分析|介绍|掌握|解读)/
  };
  var NEGATION_PREFIX = /(?:不要|不能|不可|避免|禁止|切勿|别用|不用|不使用|非)[^，。！？,.!?]{0,2}$/;
  var NEGATION_SENSITIVE = { '第一': true, '绝对': true, '独家': true, '全面': true, '领先': true };

  function isExempt(text, start, end, word) {
    var after = text.slice(end, end + 8);
    var before = text.slice(Math.max(0, start - 8), start);
    var rule = BENIGN_NEXT[word];
    if (rule && rule.test(after)) return true;
    if (word === '领先' && /(?:时间|步)$/.test(before)) return true;
    if (word === '绝对' && /^不/.test(after)) return true;
    if (NEGATION_SENSITIVE[word] && NEGATION_PREFIX.test(before)) return true;
    return false;
  }

  function scan(text, automaton) {
    var str = String(text || '');
    if (!str || !automaton || !automaton.nodes || automaton.nodes.length < 2) return [];
    var nodes = automaton.nodes;
    var candidates = [];
    var state = 0;
    // Normalize char-by-char to keep UTF-16 index alignment with the original string.
    for (var i = 0; i < str.length; i++) {
      var c = lowerChar(str.charAt(i));
      while (state && !nodes[state].next[c]) state = nodes[state].fail;
      state = nodes[state].next[c] || 0;
      var cur = state;
      while (cur) {
        var out = nodes[cur].out;
        if (out) {
          var start = i - out.key.length + 1;
          if (start >= 0 && !isExempt(str, start, i + 1, out.word) &&
              !isAllowlisted(str, start, i + 1, automaton)) {
            candidates.push({
              word: out.word,
              category: out.category,
              origin: out.origin,
              library: out.libraries[0] || 'banned',
              allLibraries: out.libraries,
              start: start,
              end: i + 1
            });
          }
        }
        cur = nodes[cur].fail;
      }
    }
    candidates.sort(function (a, b) {
      if (a.start !== b.start) return a.start - b.start;
      var lenA = a.end - a.start;
      var lenB = b.end - b.start;
      if (lenA !== lenB) return lenB - lenA;
      return (LIB_PRIORITY[b.library] || 0) - (LIB_PRIORITY[a.library] || 0);
    });
    var accepted = [];
    var lastEnd = 0;
    for (var j = 0; j < candidates.length; j++) {
      var item = candidates[j];
      if (item.start >= lastEnd) {
        accepted.push(item);
        lastEnd = item.end;
      }
    }
    return accepted;
  }

  function summarize(text, matches) {
    var str = String(text || '');
    var grouped = {
      banned: { total: 0, words: [] },
      sensitive: { total: 0, words: [] },
      extreme: { total: 0, words: [] }
    };
    var byWord = {};
    matches.forEach(function (m) {
      var lib = m.library;
      if (!grouped[lib]) grouped[lib] = { total: 0, words: [] };
      grouped[lib].total++;
      var key = lib + '\u0000' + m.word;
      if (!byWord[key]) {
        byWord[key] = { word: m.word, category: m.category, count: 0, snippets: [] };
        grouped[lib].words.push(byWord[key]);
      }
      byWord[key].count++;
      if (byWord[key].snippets.length < 3) {
        var s = Math.max(0, m.start - 18);
        var e = Math.min(str.length, m.end + 18);
        byWord[key].snippets.push((s ? '…' : '') + str.slice(s, e).replace(/\s+/g, ' ') + (e < str.length ? '…' : ''));
      }
    });
    Object.keys(grouped).forEach(function (lib) {
      grouped[lib].words.sort(function (a, b) { return b.count - a.count || a.word.localeCompare(b.word); });
    });
    return grouped;
  }

  root.XWordMatcher = {
    buildIndex: buildIndex,
    scan: scan,
    summarize: summarize
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
