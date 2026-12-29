/* XWordRadar - Library metadata, online source catalog and parser/sanitizer.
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

  // Verified public plain-text / markdown sources (updated online, no remote code execution).
  var DEFAULT_SOURCES = [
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
      id: 'ad-ffinly-sensitive',
      name: '违规引流与灰产风险词 (ffinly 合规子集)',
      library: 'sensitive',
      category: '违规引流与灰产',
      url: 'https://raw.githubusercontent.com/ffinly/sensitive-stop-words/master/广告.txt',
      format: 'lines',
      enabled: true
    },
    {
      id: 'konsheng-ad-backup',
      name: '广告类型词库 (Sensitive-lexicon 备用源)',
      library: 'banned',
      category: '网络广告合规',
      url: 'https://raw.githubusercontent.com/konsheng/Sensitive-lexicon/main/Vocabulary/广告类型.txt',
      format: 'tokens',
      enabled: false
    }
  ];

  // Conservative filters applied ONLY to remotely fetched data.
  // Keeps compliance-relevant wording and drops political / explicit / noisy entries.
  var EXCLUDE_PATTERNS = [
    /中国复兴党|四海帮|阿波罗网|曾道人|证监会|周小川|刘明康|尚福林|孔丹/,
    /主席|总理|总书记|党委书记|领导人|国务院|人大|政协|台独|港独|藏独/,
    /色情|淫秽|性交|性器官|裸聊|群交|轮奸|强奸|猥亵|口交|肛交|自慰/,
    /炸药|雷管|燃烧弹|原子弹|核弹|枪支|手枪|气枪|猎枪|子弹|弓弩|军刀|匕首/,
    /\b(?:www|http|https|\.com|\.net|\.org)\b/i,
    /^\d+$/
  ];

  var ALLOW_ASCII = /^(?:NO\.?1|TOP\.?1|100%|3\.?15|SM|QQ|VX|PDF|AI)$/i;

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

  function parseMarkdownSections(text, sections) {
    var lines = String(text).split(/\r?\n/);
    var wanted = sections && sections.length ? sections : null;
    var active = !wanted;
    var out = [];
    lines.forEach(function (line) {
      var trimmed = line.trim();
      var headingMatch = trimmed.match(/^(#{2,4})\s+(.+)$/);
      if (headingMatch) {
        // Only level-2 headings switch sections; subheadings inherit the active section.
        if (headingMatch[1].length === 2) {
          var heading = headingMatch[2].trim();
          active = wanted ? wanted.some(function (s) {
            return heading.indexOf(s) === 0 || s.indexOf(heading) === 0;
          }) : false;
        }
        return;
      }
      if (!active) return;
      // Bullet lines or bold label lines containing comma-separated terms.
      var body = trimmed.replace(/^[-*]\s+/, '').replace(/^\*\*[^*]+\*\*[:：]?/, '').trim();
      if (!body || /^\|/.test(body)) return;
      body.split(/[、,，;；/]/).forEach(function (part) {
        var w = normalizeWord(part);
        if (w) out.push(w);
      });
    });
    return out;
  }

  function parseWords(text, format, sections) {
    var raw = [];
    if (format === 'json') {
      var data = JSON.parse(text);
      if (Array.isArray(data)) {
        data.forEach(function (item) {
          if (typeof item === 'string') raw.push(item);
          else if (item && typeof item.word === 'string') raw.push(item.word);
        });
      } else if (data && typeof data === 'object') {
        Object.keys(data).forEach(function (cat) {
          var list = data[cat];
          if (Array.isArray(list)) {
            list.forEach(function (item) {
              raw.push(typeof item === 'string' ? item : (item && item.word));
            });
          }
        });
      }
    } else if (format === 'markdown-sections') {
      raw = parseMarkdownSections(text, sections);
    } else if (format === 'tokens') {
      raw = String(text).split(/[\s,，、;；|\r\n]+/);
    } else {
      // 'lines': one term per line, also tolerate comma-separated lines.
      String(text).split(/\r?\n/).forEach(function (line) {
        if (/[,，、;；]/.test(line) && line.length > 30) {
          line.split(/[,，、;；]/).forEach(function (p) { raw.push(p); });
        } else {
          raw.push(line);
        }
      });
    }
    var seen = Object.create(null);
    var result = [];
    raw.forEach(function (item) {
      var word = sanitizeWord(item);
      if (word && !seen[word]) {
        seen[word] = true;
        result.push(word);
      }
    });
    return result;
  }

  root.XWordSources = {
    LIBRARIES: LIBRARIES,
    LIBRARY_MAP: LIBRARY_MAP,
    DEFAULT_SOURCES: DEFAULT_SOURCES,
    sanitizeWord: sanitizeWord,
    parseWords: parseWords
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
