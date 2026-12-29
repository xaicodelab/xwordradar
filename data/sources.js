/* XWordRadar - Library metadata, online source catalog, parsers and suggestion resolver.
 * Classic script: attaches to globalThis.XWordSources.
 */
(function (root) {
  'use strict';

  var LIBRARIES = [
    {
      id: 'banned',
      zh: '违禁词',
      en: 'Prohibited Terms',
      color: '#e11d48',
      soft: 'rgba(225, 29, 72, 0.16)',
      descZh: '依据《广告法》《互联网广告管理办法》及行业监管清单的禁止性表述',
      descEn: 'Statutory and platform-prohibited promotional wording'
    },
    {
      id: 'sensitive',
      zh: '敏感词',
      en: 'Sensitive Terms',
      color: '#d97706',
      soft: 'rgba(217, 119, 6, 0.18)',
      descZh: '依据《网络信息内容生态治理规定》的违法与不良内容风险词（非涉政）',
      descEn: 'Content-risk terms for illegal or harmful online content (non-political)'
    },
    {
      id: 'extreme',
      zh: '极限词',
      en: 'Superlative Terms',
      color: '#7c3aed',
      soft: 'rgba(124, 58, 237, 0.16)',
      descZh: '《广告法》第九条第三项及《广告绝对化用语执法指南》相关绝对化用语',
      descEn: 'Absolute / superlative expressions under Ad Law Article 9(3)'
    }
  ];

  var LIBRARY_MAP = {};
  LIBRARIES.forEach(function (lib) { LIBRARY_MAP[lib.id] = lib; });

  // Verified public data URLs corresponding to the 4 reference projects:
  // houbb/sensitive-word + sensitive-word-data, konsheng/Sensitive-lexicon,
  // open-moderation-lexicon (npm/CDN artifact).
  var DEFAULT_SOURCES = [
    {
      id: 'houbb-allowlist',
      name: 'sensitive-word 内置白名单 (houbb)',
      library: 'allowlist',
      category: '误报豁免',
      url: 'https://raw.githubusercontent.com/houbb/sensitive-word-data/main/src/main/resources/sensitive_word_allow.txt',
      format: 'lines',
      enabled: true
    },
    {
      id: 'konsheng-ad',
      name: '广告类型词库 (Sensitive-lexicon)',
      library: 'banned',
      category: '网络广告合规',
      url: 'https://raw.githubusercontent.com/konsheng/Sensitive-lexicon/main/Vocabulary/广告类型.txt',
      format: 'tokens',
      enabled: true
    },
    {
      id: 'oml-structured',
      name: '结构化合规词库 (open-moderation-lexicon 安全分类)',
      library: 'sensitive',
      category: '开源结构化词库',
      url: 'https://cdn.jsdelivr.net/npm/open-moderation-lexicon@0.1.0/data/generated/lexicon.json',
      format: 'oml-lexicon',
      allowedCategories: ['advertising', 'covid-19', 'supplementary', 'corruption'],
      enabled: true
    },
    {
      id: 'checker-ad-extreme',
      name: '广告法极限词清单 (content-compliance-checker)',
      library: 'extreme',
      category: '绝对化用语',
      url: 'https://raw.githubusercontent.com/mengbao/content-compliance-checker/main/SKILL.md',
      format: 'markdown-sections',
      sections: ['一、广告法极限词'],
      enabled: true
    },
    {
      id: 'checker-medical-finance',
      name: '医疗功效与金融承诺词表 (content-compliance-checker)',
      library: 'banned',
      category: '行业合规声明',
      url: 'https://raw.githubusercontent.com/mengbao/content-compliance-checker/main/SKILL.md',
      format: 'markdown-sections',
      sections: ['二、医疗功效词', '三、金融承诺词', '五、补充检测类别'],
      enabled: true
    },
    {
      id: 'ad-ffinly-banned',
      name: '互联网广告与垃圾信息词库 (ffinly)',
      library: 'banned',
      category: '网络广告合规',
      url: 'https://raw.githubusercontent.com/ffinly/sensitive-stop-words/master/广告.txt',
      format: 'lines',
      enabled: true
    },
    {
      id: 'houbb-tags',
      name: '标签词表 (sensitive-word-data 合规标签子集)',
      library: 'sensitive',
      category: '违法与赌博标签',
      url: 'https://raw.githubusercontent.com/houbb/sensitive-word-data/main/src/main/resources/sensitive_word_tags.txt',
      format: 'houbb-tags',
      allowedTags: ['广告', '违法', '赌博', '3', '4'],
      enabled: true
    },
    {
      id: 'houbb-dict',
      name: '全量敏感词字典 (sensitive-word-data 6W+ 合规子集)',
      library: 'banned',
      category: '全量合规子集',
      url: 'https://raw.githubusercontent.com/houbb/sensitive-word-data/main/src/main/resources/sensitive_word_dict.txt',
      format: 'lines',
      enabled: true
    },
    {
      id: 'konsheng-ad-backup',
      name: '广告类型词库备用源 (Sensitive-lexicon)',
      library: 'extreme',
      category: '广告引流词',
      url: 'https://raw.githubusercontent.com/konsheng/Sensitive-lexicon/main/Vocabulary/广告类型.txt',
      format: 'tokens',
      enabled: false
    }
  ];

  // Conservative filters applied ONLY to remotely fetched word data.
  var EXCLUDE_PATTERNS = [
    /中国复兴党|四海帮|阿波罗网|曾道人|证监会|周小川|刘明康|尚福林|孔丹/,
    /主席|总理|总书记|党委书记|领导人|国务院|人大|政协|台独|港独|藏独/,
    /色情|淫秽|性交|性器官|裸聊|群交|轮奸|强奸|猥亵|口交|肛交|自慰/,
    /炸药|雷管|燃烧弹|原子弹|核弹|枪支|手枪|气枪|猎枪|子弹|弓弩|军刀|匕首/,
    /\b(?:www|http|https|\.com|\.net|\.org)\b/i,
    /^\d+$/
  ];

  var ALLOW_ASCII = /^(?:NO\.?1|TOP\.?1|100%|3\.?15|SM|QQ|VX|PDF|AI)$/i;
  // Categories from open-moderation-lexicon allowed into the safe subset.
  var OML_SAFE_CATEGORIES = ['advertising', 'covid-19', 'supplementary', 'corruption'];

  function normalizeWord(raw) {
    if (typeof raw !== 'string') return '';
    return raw.replace(/^[\s"'「」『』\[\]()（）·•\-—]+|[\s"'「」『』\[\]()（）·•\-—]+$/g, '').trim();
  }

  function sanitizeWord(raw) {
    var word = normalizeWord(raw);
    if (!word) return '';
    if (word.length < 2 || word.length > 40) return '';
    if (/\s{2,}/.test(word)) return '';
    var cjkCount = (word.match(/[\u3400-\u9fff]/g) || []).length;
    if (!cjkCount && !ALLOW_ASCII.test(word)) return '';
    if (word.replace(/[\u3400-\u9fff]/g, '').length > word.length * 0.55 && !ALLOW_ASCII.test(word)) return '';
    for (var i = 0; i < EXCLUDE_PATTERNS.length; i++) {
      if (EXCLUDE_PATTERNS[i].test(word)) return '';
    }
    return word;
  }

  function parseAllowlist(text) {
    var seen = Object.create(null);
    var out = [];
    String(text || '').replace(/^\ufeff/, '').split(/\r?\n/).forEach(function (line) {
      var w = normalizeWord(line.replace(/#.*$/, ''));
      if (w && w.length >= 2 && w.length <= 30 && /[\u3400-\u9fff]/.test(w) && !seen[w]) {
        seen[w] = true;
        out.push(w);
      }
    });
    return out;
  }

  function parseMarkdownSections(text, sections) {
    var lines = String(text).split(/\r?\n/);
    var wanted = sections && sections.length ? sections : null;
    var active = !wanted;
    var out = [];
    lines.forEach(function (line) {
      var trimmed = line.trim();
      var headingMatch = trimmed.match(/^(#{2,4})\s+(.+)$/);
      if (headingMatch) {
        if (headingMatch[1].length === 2) {
          var heading = headingMatch[2].trim();
          active = wanted ? wanted.some(function (s) {
            return heading.indexOf(s) === 0 || s.indexOf(heading) === 0;
          }) : false;
        }
        return;
      }
      if (!active) return;
      var body = trimmed.replace(/^[-*]\s+/, '').replace(/^\*\*[^*]+\*\*[:：]?/, '').trim();
      if (!body || /^\|/.test(body)) return;
      body.split(/[、,，;；/]/).forEach(function (part) {
        var w = normalizeWord(part);
        if (w) out.push({ word: w, category: '' });
      });
    });
    return out;
  }

  // open-moderation-lexicon compact artifact (formatVersion 1)
  function parseOmlLexicon(text, allowedCategories) {
    var data = JSON.parse(text);
    if (!data || data.formatVersion !== 1 || !Array.isArray(data.categories)) {
      throw new Error('Unsupported open-moderation-lexicon artifact');
    }
    var wanted = allowedCategories && allowedCategories.length ? allowedCategories : OML_SAFE_CATEGORIES;
    var terms = String(data.terms || '').split('\n');
    var catIdx = String(data.categoryIndex || '').split(',').map(function (x) { return Number.parseInt(x, 10); });
    var out = [];
    for (var i = 0; i < terms.length; i++) {
      var cat = data.categories[catIdx[i]];
      if (!cat || wanted.indexOf(cat.id) === -1) continue;
      out.push({ word: terms[i], category: cat.displayName || cat.id });
    }
    return out;
  }

  // houbb/sensitive-word-data tag file: "word tag1,tag2" (system tags may be numeric)
  function parseHoubbTags(text, allowedTags) {
    var wanted = allowedTags && allowedTags.length ? allowedTags : ['广告', '违法', '赌博', '3', '4'];
    var out = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var parts = line.trim().split(/\s+/);
      if (parts.length < 2) return;
      var tags = parts.slice(1).join(',').split(',');
      if (!tags.some(function (t) { return wanted.indexOf(t.trim()) !== -1; })) return;
      out.push({ word: parts[0], category: '标签:' + tags.join('/') });
    });
    return out;
  }

  function parseWords(text, format, options) {
    var opts = Array.isArray(options) ? { sections: options } : (options || {});
    var raw = [];
    if (format === 'oml-lexicon') {
      raw = parseOmlLexicon(text, opts.allowedCategories);
    } else if (format === 'houbb-tags') {
      raw = parseHoubbTags(text, opts.allowedTags);
    } else if (format === 'json') {
      var data = JSON.parse(text);
      if (Array.isArray(data)) {
        data.forEach(function (item) {
          if (typeof item === 'string') raw.push({ word: item, category: '' });
          else if (item && typeof item.word === 'string') raw.push({ word: item.word, category: item.category || '' });
        });
      } else if (data && typeof data === 'object') {
        Object.keys(data).forEach(function (cat) {
          var list = data[cat];
          if (Array.isArray(list)) {
            list.forEach(function (item) {
              raw.push({ word: typeof item === 'string' ? item : (item && item.word), category: cat });
            });
          }
        });
      }
    } else if (format === 'markdown-sections') {
      raw = parseMarkdownSections(text, opts.sections);
    } else if (format === 'tokens') {
      String(text).split(/[\s,，、;；|\r\n]+/).forEach(function (p) { raw.push({ word: p, category: '' }); });
    } else {
      String(text).split(/\r?\n/).forEach(function (line) {
        if (/[,，、;；]/.test(line) && line.length > 30) {
          line.split(/[,，、;；]/).forEach(function (p) { raw.push({ word: p, category: '' }); });
        } else {
          raw.push({ word: line, category: '' });
        }
      });
    }
    var seen = Object.create(null);
    var result = [];
    raw.forEach(function (item) {
      var word = sanitizeWord(item && item.word);
      if (word && !seen[word]) {
        seen[word] = true;
        result.push({ word: word, category: (item && item.category) || '' });
      }
    });
    return result;
  }

  function suggestReplacement(word, library, customReplacements, curated) {
    var dict = curated || root.XWordReplacements || {};
    var custom = customReplacements || {};
    if (custom[word]) return { suggestion: custom[word], source: 'custom' };
    if (dict.exact && dict.exact[word]) return { suggestion: dict.exact[word], source: 'curated' };
    if (dict.patterns) {
      for (var i = 0; i < dict.patterns.length; i++) {
        var rule = dict.patterns[i];
        try {
          if (new RegExp(rule.re).test(word)) {
            return { suggestion: String(rule.suggestion).replace(/\\1/g, word.replace(/^最/, '')), source: 'pattern' };
          }
        } catch (e) { /* ignore invalid rule */ }
      }
    }
    var fallback = (dict.categoryFallback && dict.categoryFallback[library]) ||
      '请结合语境与事实依据自行评估，改为客观、可核验的表述';
    return { suggestion: fallback, source: 'fallback' };
  }

  root.XWordSources = {
    LIBRARIES: LIBRARIES,
    LIBRARY_MAP: LIBRARY_MAP,
    DEFAULT_SOURCES: DEFAULT_SOURCES,
    OML_SAFE_CATEGORIES: OML_SAFE_CATEGORIES,
    sanitizeWord: sanitizeWord,
    parseAllowlist: parseAllowlist,
    parseWords: parseWords,
    suggestReplacement: suggestReplacement
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
