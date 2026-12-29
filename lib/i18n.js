/* XWordRadar - Browser locale detection and bilingual UI strings.
 * Rule: Chinese browser UI -> Chinese labels; any other language -> English labels;
 * if the language environment cannot be determined -> English labels.
 * Classic script: attaches to globalThis.XWordI18n.
 */
(function (root) {
  'use strict';

  var STRINGS = {
    zh: {
      scanButton: '开始检测',
      rescanButton: '重新检测',
      appName: 'XWordRadar',
      tagline: '违禁词 · 敏感词 · 极限词 本地检测',
      selectLibraries: '检测词库（可多选）',
      allSelected: '已全选',
      noneSelected: '请至少选择一项',
      results: '检测结果',
      noHits: '未检测到所选词库中的风险词汇',
      hitsSummary: '共命中 {total} 处，涉及 {words} 个词条',
      pageScanned: '已扫描页面并高亮标注',
      highlightFailed: '页面不支持注入高亮，以下为分类词汇清单',
      restrictedPage: '浏览器限制访问此页面（如 chrome:// 或扩展页），无法读取页面内容。可在下方粘贴文本进行检测。',
      scanFailed: '检测失败',
      truncated: '页面内容较大，仅扫描前 {limit} 字符',
      liveNotes: '因语境与事实依据不同，命中词仅供参考，并不必然违法。',
      pageCheck: '页面检测',
      textCheck: '文本快速检测',
      textPlaceholder: '在此粘贴需要检测的文案…',
      runTextCheck: '检测文本',
      syncNow: '在线更新词库',
      syncing: '正在同步…',
      synced: '词库已更新',
      syncFailed: '同步失败，已保留本地词库',
      lastSync: '上次同步：{time}',
      neverSync: '尚未在线同步',
      disclaimerTitle: '免责声明',
      disclaimerBrief: '数据可能非最新，请自行核验，勿完全依赖插件',
      disclaimer: '本插件词库整理自公开法律法规、监管提示与开源词库，可能并非最新或存在遗漏、误报；绝对化用语及合规判定需结合具体语境、行业与事实证据综合判断。检测结果仅供辅助自查，请用户自行核验并把控发布内容，切勿完全依赖本插件的判断，亦不构成法律意见。',
      clearHighlights: '清除高亮',
      openOptions: '词库管理',
      wordsCount: '{count} 条',
      total: '合计',
      occurrences: '{count} 处',
      backToScan: '返回检测',
      sourceInfo: '词库来源与版本',
      reset: '恢复内置词库',
      addWord: '添加词条',
      delete: '删除',
      importFile: '导入本地词表',
      save: '保存',
      cancel: '取消',
      enabled: '启用',
      disabled: '停用',
      languageMode: '界面语言',
      auto: '跟随浏览器（无法识别时用英文）',
      highlightPage: '在页面高亮命中词',
      suggestion: '建议替换',
      copy: '复制',
      copyReport: '复制结果',
      copied: '已复制',
      noSuggestion: '请结合语境自行评估',
      allowlistNote: '已启用白名单豁免',
      firstRunHint: '首次使用请点击「在线更新词库」获取最新完整词库（当前仅内置 {count} 条基础词条）',
      syncRetryHint: '在线词库同步未成功，当前仅使用内置 {count} 条基础词条，请检查网络后重试',
      bannerAction: '立即更新'
    },
    en: {
      scanButton: 'Run Compliance Scan',
      rescanButton: 'Re-run Scan',
      appName: 'XWordRadar',
      tagline: 'Local scanner for prohibited, sensitive & superlative terms',
      selectLibraries: 'Dictionaries to scan (multi-select)',
      allSelected: 'All selected',
      noneSelected: 'Select at least one dictionary',
      results: 'Scan Results',
      noHits: 'No flagged terms found in the selected dictionaries',
      hitsSummary: '{total} matches across {words} unique terms',
      pageScanned: 'Page scanned and matches highlighted',
      highlightFailed: 'In-page highlighting unavailable; categorized terms are listed below',
      restrictedPage: 'This page is restricted by the browser (e.g. chrome:// or extension pages) and its content cannot be read. Paste text below to run a scan.',
      scanFailed: 'Scan failed',
      truncated: 'Large page: only the first {limit} characters were scanned',
      liveNotes: 'Matches are advisory only; whether a phrase is unlawful depends on context and evidence.',
      pageCheck: 'Page Scan',
      textCheck: 'Quick Text Check',
      textPlaceholder: 'Paste copy here to check…',
      runTextCheck: 'Check Text',
      syncNow: 'Update Dictionaries Online',
      syncing: 'Syncing…',
      synced: 'Dictionaries updated',
      syncFailed: 'Sync failed; local dictionaries were kept',
      lastSync: 'Last sync: {time}',
      neverSync: 'Never synced online',
      disclaimerTitle: 'Disclaimer',
      disclaimerBrief: 'Data may be outdated; verify yourself, do not rely solely on this plugin',
      disclaimer: 'Dictionaries are compiled from public statutes, regulator guidance and open-source lexicons and may not be up to date or free of false positives/omissions. Whether a term is unlawful must be judged in context with industry rules and factual evidence. Results are for assisted self-review only: verify all content yourself and never rely solely on this extension. This is not legal advice.',
      clearHighlights: 'Clear Highlights',
      openOptions: 'Manage Dictionaries',
      wordsCount: '{count} terms',
      total: 'Total',
      occurrences: '{count} hits',
      backToScan: 'Back to Scan',
      sourceInfo: 'Sources & Version',
      reset: 'Restore Built-in',
      addWord: 'Add Term',
      delete: 'Delete',
      importFile: 'Import Word List',
      save: 'Save',
      cancel: 'Cancel',
      enabled: 'Enabled',
      disabled: 'Disabled',
      languageMode: 'UI Language',
      auto: 'Follow browser (English if undetectable)',
      highlightPage: 'Highlight matches on page',
      suggestion: 'Suggested replacement',
      copy: 'Copy',
      copyReport: 'Copy report',
      copied: 'Copied',
      noSuggestion: 'Review in context',
      allowlistNote: 'Allowlist exemptions active',
      firstRunHint: 'First time here? Click "Update Dictionaries Online" to load the full lexicon (currently {count} built-in terms only).',
      syncRetryHint: 'Online sync did not complete; only {count} built-in terms are loaded. Check your network and try again.',
      bannerAction: 'Update Now'
    }
  };

  var LANG_RE = /^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*$/i;

  function isValidLang(value) {
    return typeof value === 'string' && LANG_RE.test(value.trim());
  }

  function detectLanguage() {
    var candidates = [];
    var acceptedPromise = Promise.resolve([]);

    // Primary signal: Chrome's accepted UI languages (Manifest V3 returns a Promise).
    try {
      if (root.chrome && chrome.i18n && typeof chrome.i18n.getAcceptLanguages === 'function') {
        acceptedPromise = Promise.resolve(chrome.i18n.getAcceptLanguages()).catch(function () { return []; });
      }
    } catch (e) { /* ignore detection errors */ }

    return acceptedPromise.then(function (accepted) {
      candidates = candidates.concat(Array.isArray(accepted) ? accepted : []);
      try {
        if (root.chrome && chrome.i18n && typeof chrome.i18n.getUILanguage === 'function') {
          candidates.push(chrome.i18n.getUILanguage());
        }
      } catch (e) { /* ignore */ }
      try {
        if (typeof navigator !== 'undefined') {
          if (navigator.languages) candidates = candidates.concat(Array.prototype.slice.call(navigator.languages));
          if (navigator.language) candidates.push(navigator.language);
        }
      } catch (e) { /* ignore */ }

      var valid = candidates.filter(isValidLang).map(function (x) { return x.trim(); });
      if (!valid.length) return 'en'; // Unable to detect -> English only.
      return valid.some(function (lang) { return /^zh(?:[-_]|$)/i.test(lang); }) ? 'zh' : 'en';
    }).catch(function () {
      return 'en';
    });
  }

  function t(lang, key, params) {
    var dict = STRINGS[lang === 'zh' ? 'zh' : 'en'];
    var s = dict[key] || STRINGS.en[key] || key;
    if (params) {
      Object.keys(params).forEach(function (k) {
        s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), String(params[k]));
      });
    }
    return s;
  }

  root.XWordI18n = {
    detectLanguage: detectLanguage,
    t: t,
    STRINGS: STRINGS
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
