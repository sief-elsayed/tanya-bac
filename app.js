'use strict';

var DATA_URL = './data/content.json';
var K_PROGRESS = 'bac.progress.v1';
var K_DATA = 'bac.data.v1';
var K_INSTALL = 'bac.install.dismissed.v1';
var LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

var DATA = null;
var offlineCopy = false;
var installEvent = null;

var view = document.getElementById('view');
var topbar = document.getElementById('topbar');
var topTitle = document.getElementById('topTitle');
var topSub = document.getElementById('topSub');
var backBtn = document.getElementById('backBtn');
var netbar = document.getElementById('netbar');

/* ---------- motion: entrance, navigation, tap ---------- */
var RMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
function reducedMotion() { return !!(RMQ && RMQ.matches); }
var bootEl = document.getElementById('boot');
var BOOT_T0 = Date.now();
var PAINTED = false;

function fadeIn() {
  if (!view || reducedMotion()) return;
  view.classList.remove('enter');
  void view.offsetWidth; /* restart the animation on every navigation */
  view.classList.add('enter');
}
function dropBoot() {
  if (!bootEl) return;
  var el = bootEl; bootEl = null;
  el.classList.add('out');
  var kill = function () { if (el.parentNode) el.parentNode.removeChild(el); };
  if (reducedMotion()) return kill();
  var gone = false;
  var fin = function () { if (gone) return; gone = true; kill(); };
  el.addEventListener('transitionend', fin);
  setTimeout(fin, 420); /* fallback if the transition never reports */
}
function hideBoot() {
  if (!bootEl) return;
  var wait = Math.max(0, 240 - (Date.now() - BOOT_T0));
  setTimeout(dropBoot, wait);
}
function entered() {
  if (PAINTED) return;
  PAINTED = true;
  if (bootEl) hideBoot(); else fadeIn();
}
/* if the content is slow, let the overlay go and show the placeholders instead */
setTimeout(function () { hideBoot(); }, 850);
/* iOS only fires :active when the page listens for touch */
document.addEventListener('touchstart', function () {}, { passive: true });

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function ar(n) {
  return String(n);
}
function metaLine(parts) {
  return parts.filter(Boolean).map(function (t) {
    return '<span class="seg">' + esc(t) + '</span>';
  }).join('');
}
function loadProgress() {
  try { return JSON.parse(localStorage.getItem(K_PROGRESS)) || {}; } catch (e) { return {}; }
}
var PROGRESS = loadProgress();
function saveProgress() {
  try { localStorage.setItem(K_PROGRESS, JSON.stringify(PROGRESS)); } catch (e) {}
}
function curTerm() { return PROGRESS.term === 2 ? 2 : 1; }
function setTerm(n) {
  PROGRESS.term = (n === 2 ? 2 : 1);
  saveProgress();
}
function termSuffix() { return curTerm() === 2 ? '@t2' : ''; }
function recKey(sid, lid) {
  var sub = subjectById(sid);
  if (sub && lidShared(sub, lid)) return sid + '/' + lid;
  if (sub && secShared(sectionOfLesson(sub, lid))) return sid + '/' + lid;
  return sid + termSuffix() + '/' + lid;
}
function secKey(sid, secId) {
  var sub = subjectById(sid);
  if (sub && secShared(sectionById(sub, secId))) return 'sec:' + sid + '/' + secId;
  return 'sec:' + sid + termSuffix() + '/' + secId;
}
function termName(n) { return 'الترم ' + ((n || curTerm()) === 1 ? 'الأول' : 'التاني'); }
function termOfLesson(sub, l) {
  var t = l && l.term;
  if (t === 1 || t === '1') return 1;
  if (t === 2 || t === '2') return 2;
  return (+sub.term === 2) ? 2 : 1;
}
function secShared(sec) { return !!(sec && sec.shared); }
function lessonShared(sub, l) {
  if (!l) return false;
  if (l.shared) return true;
  return secShared(sectionOfLesson(sub, l.id));
}
function inTerm(sub, l) { return lessonShared(sub, l) || termOfLesson(sub, l) === curTerm(); }
function termOfIdea(sub, r) {
  var t = r && r.term;
  if (t === 1 || t === '1') return 1;
  if (t === 2 || t === '2') return 2;
  return (+sub.term === 2) ? 2 : 1;
}
var SHARED_SKILLS = ['reading', 'writing', 'essay'];
function skillShared(t) { return SHARED_SKILLS.indexOf(String(t || '')) >= 0; }
function ruleShared(r) {
  if (!r) return false;
  var sk = String(r.skill || '');
  if (sk === 'grammar' || sk === 'grammar_cumulative') return true;
  return skillShared(sk);
}
function lidShared(sub, lid) {
  lid = String(lid || '');
  if (lid.indexOf('gq/') === 0) return true;
  if (lid.indexOf('sk/') === 0) {
    var e = sub ? skillEntryById(sub, lid.slice(3)) : null;
    return !!(e && skillShared(e.skill));
  }
  return false;
}
function sharedQsOf(sub) {
  var n = grammarQs(sub).length;
  skillQsAll(sub).forEach(function (q) { if (q && skillShared(q.type)) n++; });
  return n;
}
function sharedIdeasOf(sub) { return ideasOf(sub).filter(function (r) { return ruleShared(r); }); }
function inIdeaTerm(sub, r) { return ruleShared(r) || !!(r && r.shared) || termOfIdea(sub, r) === curTerm(); }
function rec(sid, lid) {
  var k = recKey(sid, lid);
  if (!PROGRESS[k] || typeof PROGRESS[k] !== 'object') PROGRESS[k] = {};
  if (!PROGRESS[k].answers || typeof PROGRESS[k].answers !== 'object') PROGRESS[k].answers = {};
  return PROGRESS[k];
}
function shuffle(list) {
  var a = list.slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
/* Stored answers are keyed by position in the lesson's bank. When content changes,
   a stored position can fall outside the bank or point at a different question, so
   drop anything that no longer lines up rather than leaving a question marked as
   answered that the student never answered. */
function sanitizeProgress() {
  var changed = false;
  ((DATA && DATA.subjects) || []).forEach(function (sub) {
    allLessons(sub).forEach(function (l) {
      var n = questionsOf(l).length;
      var r = PROGRESS[recKey(sub.id, l.id)];
      if (!r || typeof r !== 'object') return;
      if (r.answers && typeof r.answers === 'object') {
        Object.keys(r.answers).forEach(function (k) {
          var i = +k;
          if (!(i >= 0 && i < n) || isNaN(i)) { delete r.answers[k]; changed = true; }
        });
      }
      if (r.attempt && r.attempt.qs && r.attempt.qs.some(function (i) { return !(i >= 0 && i < n); })) {
        r.attempt = null;
        changed = true;
      }
    });
  });
  if (changed) saveProgress();
  return changed;
}
function answeredKeys(r) {
  var out = [];
  Object.keys((r && r.answers) || {}).forEach(function (k) {
    var v = r.answers[k];
    if (v !== null && v !== undefined) out.push(+k);
  });
  return out;
}
function attemptTarget(bankSize) { return Math.min(5, bankSize); }
function sectionTarget(poolSize) { return Math.min(10, poolSize); }
function pickedWord(n) {
  if (n === 1) return 'درس واحد مختار';
  if (n === 2) return 'درسين مختارين';
  if (n >= 3 && n <= 10) return ar(n) + ' دروس مختارة';
  return ar(n) + ' درس مختار';
}
function startAttempt(sub, lesson) {
  var bank = questionsOf(lesson);
  var n = bank.length;
  if (!n) return null;
  var r = rec(sub.id, lesson.id);
  var seen = answeredKeys(r);
  var tf = typeFilterOf(typeFKey('l', sub.id, lesson.id));
  var idx = [];
  for (var i = 0; i < n; i++) {
    if (tf && (bank[i].type || '') !== tf) continue;
    idx.push(i);
  }
  if (!idx.length) return null;
  var unseen = [];
  idx.forEach(function (i) { if (seen.indexOf(i) < 0) unseen.push(i); });
  var target = attemptTarget(idx.length);
  var picked = shuffle(unseen).slice(0, target);
  if (picked.length < target) {
    var rest = shuffle(seen.filter(function (i) { return picked.indexOf(i) < 0; }));
    while (picked.length < target && rest.length) picked.push(rest.shift());
  }
  r.attempt = {
    qs: picked,
    orders: picked.map(function (qi) {
      return shuffle(bank[qi].options.map(function (_, oi) { return oi; }));
    }),
    pos: 0,
    picks: {}
  };
  saveProgress();
  return r.attempt;
}
function attemptOf(sub, lesson, autoStart) {
  var r = rec(sub.id, lesson.id);
  if (!r.attempt || !r.attempt.qs || !r.attempt.qs.length) {
    return autoStart ? startAttempt(sub, lesson) : null;
  }
  return r.attempt;
}
function attemptFinished(a) {
  if (!a || !a.qs) return false;
  return a.qs.every(function (qi) { return a.picks[qi] !== undefined && a.picks[qi] !== null; });
}
function scopePool(sub, scope, noFilter) {
  var tf = noFilter ? '' : typeFilterOf(typeFKey('s', sub.id, scope.id));
  var out = [];
  var picked = pickedLessons(sub, scope);
  picked.forEach(function (l) {
    questionsOf(l).forEach(function (q, qi) {
      if (tf && (q.type || '') !== tf) return;
      out.push({ lid: l.id, qi: qi });
    });
  });
  if (curTerm() === 1 && scope.id === SUBJ_SCOPE && picked.length === scopeLessons(sub, scope).length) {
    virtualGroups(sub).forEach(function (g) {
      var vl = virtualLesson(sub, g.id);
      if (!vl) return;
      vl.questions.forEach(function (q, i) {
        if (tf && (q.type || '') !== tf) return;
        out.push({ lid: vl.id, qi: i });
      });
    });
  }
  return out;
}
function sectionPool(sub, sec) { return scopePool(sub, sec); }
function itemKey(it) { return it.lid + ':' + it.qi; }
function sectionRec(sid, secId) {
  var k = secKey(sid, secId);
  if (!PROGRESS[k] || typeof PROGRESS[k] !== 'object') PROGRESS[k] = {};
  return PROGRESS[k];
}
function startScopeAttempt(sub, scope) {
  var pool = scopePool(sub, scope);
  if (!pool.length) return null;
  var recS = sectionRec(sub.id, scope.id);
  var unseen = [], seen = [];
  pool.forEach(function (it) {
    var l = lessonById(sub, it.lid);
    var r = l ? rec(sub.id, l.id) : null;
    var v = r && r.answers ? r.answers[it.qi] : null;
    (v === null || v === undefined ? unseen : seen).push(it);
  });
  var target = sectionTarget(pool.length);
  var picked = shuffle(unseen).slice(0, target);
  if (picked.length < target) {
    var rest = shuffle(seen);
    while (picked.length < target && rest.length) picked.push(rest.shift());
  }
  recS.attempt = {
    items: picked,
    orders: picked.map(function (it) {
      var l = lessonById(sub, it.lid);
      var q = l.questions[it.qi];
      return shuffle(q.options.map(function (_, oi) { return oi; }));
    }),
    pos: 0,
    picks: {}
  };
  saveProgress();
  return recS.attempt;
}
function startSectionAttempt(sub, sec) { return startScopeAttempt(sub, sec); }
function scopeAttemptOf(sub, scope, autoStart) {
  var recS = sectionRec(sub.id, scope.id);
  if (!recS.attempt || !recS.attempt.items || !recS.attempt.items.length) {
    return autoStart ? startScopeAttempt(sub, scope) : null;
  }
  return recS.attempt;
}
function sectionAttemptOf(sub, sec, autoStart) { return scopeAttemptOf(sub, sec, autoStart); }
function scopeAnsweredCount(sub, scope) {
  var n = 0;
  ((scope && scope.lessons) || []).forEach(function (l) {
    var r = rec(sub.id, l.id);
    n += answeredKeys(r).length;
  });
  return n;
}
function sectionAnsweredCount(sub, sec) { return scopeAnsweredCount(sub, sec); }
function subjectById(id) {
  var s = (DATA.subjects || []).filter(function (x) { return x.id === id; });
  return s.length ? s[0] : null;
}
function sectionsOf(sub) { return (sub && sub.sections) || []; }
function sectionTitle(sec) {
  var t = (sec && (sec.title || sec.name)) || '';
  if (t && secShared(sec)) return t + ' (تراكمي)';
  return t;
}
function allLessons(sub) {
  var secs = sectionsOf(sub);
  var out = [];
  if (secs.length) {
    secs.forEach(function (sec) {
      (sec.lessons || []).forEach(function (l) { out.push(l); });
    });
  } else {
    out = (sub && sub.lessons) || [];
  }
  return out.filter(function (l) { return inTerm(sub, l); });
}
function lessonsOfTerm(sub, t) {
  var secs = sectionsOf(sub);
  var out = [];
  if (secs.length) secs.forEach(function (sec) { (sec.lessons || []).forEach(function (l) { out.push(l); }); });
  else out = (sub && sub.lessons) || [];
  return out.filter(function (l) { return termOfLesson(sub, l) === t || (t === 2 && lessonShared(sub, l)); });
}
function hasTermContent(sub, t) {
  if (lessonsOfTerm(sub, t).length) return true;
  if (t === 1) return true;
  return ideasOf(sub).some(function (r) { return termOfIdea(sub, r) === t; });
}
function lessonById(sub, id) {
  var vl = virtualLesson(sub, id);
  if (vl) return vl;
  var l = allLessons(sub).filter(function (x) { return x.id === id; });
  return l.length ? l[0] : null;
}
function sectionById(sub, id) {
  var s = sectionsOf(sub).filter(function (x) { return x.id === id; });
  return s.length ? s[0] : null;
}
function sectionOfLesson(sub, lid) {
  var found = null;
  sectionsOf(sub).forEach(function (sec) {
    if (found) return;
    if ((sec.lessons || []).some(function (l) { return l.id === lid; })) found = sec;
  });
  return found;
}
function questionsOf(lesson) { return (lesson && lesson.questions) || []; }
function ideasOf(lesson) { return (lesson && lesson.ideas) || []; }
function unitLabel(u) {
  if (u === null || u === undefined || u === '') return '';
  var v = String(u);
  return /^[0-9]+$/.test(v) ? 'الوحدة ' + ar(+v) : v;
}
var TYPE_AR = { grammar: 'جرامر', vocabulary: 'مفردات', reading: 'قراءة', writing: 'كتابة', criticism: 'نقد', essay: 'مقال' };
var TYPE_ORDER = ['grammar', 'vocabulary', 'reading', 'writing', 'criticism', 'essay'];
function typeLabel(t) { return t ? (TYPE_AR[t] || String(t)) : ''; }
function lessonSkillLabel(l) {
  if (!l) return '';
  var t = l.skill_ar || typeLabel(l.skill);
  return t ? String(t) : '';
}
function skillBadge(l) {
  var t = lessonSkillLabel(l);
  return t ? '<span class="chip skill" dir="auto">' + esc(t) + '</span>' : '';
}
/* ---------- where a question actually comes from ---------- */
var GRADE_SHORT = { 'الأول': 'أولى', 'الثاني': 'تانية', 'الثالث': 'تالتة' };
function gradeShort(text) {
  var m = /الصف\s+(الأول|الثاني|الثالث)\s+(الثانوي|الإعدادي)/.exec(String(text || ''));
  if (!m) return '';
  var stage = m[2] === 'الثانوي' ? 'ثانوي' : (m[2] === 'الإعدادي' ? 'إعدادي' : m[2]);
  return (GRADE_SHORT[m[1]] || m[1]) + ' ' + stage;
}
function bookShortName(text) {
  var t = String(text || '');
  if (t.indexOf('نحو') > -1 || t.indexOf('النحو') > -1) return 'نحو';
  if (t.indexOf('بلاغة') > -1 || t.indexOf('البلاغة') > -1) return 'بلاغة';
  if (t.indexOf('الأداءات والتقييمات') > -1) return 'كتاب التقييمات';
  if (t.indexOf('الإنجليزية') > -1 || t.indexOf('الانجليزية') > -1) return 'إنجليزي';
  if (t.indexOf('كتاب التلاميذ') > -1) return 'كتاب التلاميذ';
  if (t.indexOf('اللغة العربية') > -1 || t.indexOf('عربي') > -1) return 'عربي';
  return 'كتاب الوزارة';
}
/* a question counts as book-sourced only when the data records a book AND a page */
function bookOf(q) {
  if (!q || q.origin === 'ministry') return null;
  var page = (q.page !== undefined && q.page !== null && q.page !== '') ? String(q.page) : '';
  var src = String(q.src || '');
  var source = String(q.source || '');
  var parts = source.split('—').map(function (s) { return s.trim(); }).filter(Boolean);
  if (!page && parts.length > 1) {
    var m = /^ص\s*([0-9\u0660-\u0669]+(?:\s*-\s*[0-9\u0660-\u0669]+)?)$/.exec(parts[parts.length - 1]);
    if (m) page = m[1];
  }
  if (!page) return null;
  var book = '';
  var paren = /\(([^)]+)\)/.exec(src);
  if (paren) book = paren[1];
  else if (src && src !== 'ministry') book = src;
  else if (parts.length) book = parts[0];
  if (!book) return null;
  book = book.replace(/\s*-\s*ص\s*[0-9\u0660-\u0669]+\s*$/, '').trim();
  if (!book) return null;
  var grade = gradeShort(book);
  return {
    page: page,
    label: bookShortName(book) + (grade ? ' ' + grade : '') + ' · ص' + page,
    full: book + ' — ص' + page
  };
}
function originChipHtml(q) {
  if (q && q.origin === 'ministry') return '<span class="chip gold">سؤال وزاري</span>';
  var b = bookOf(q);
  if (b) return '<span class="chip book">' + esc(b.label) + '</span>';
  return '<span class="chip">تدريب من عندنا</span>';
}
function srcLineHtml(q) {
  var line = (q && q.source) ? String(q.source) : '';
  if (!line) {
    var b = bookOf(q);
    if (b) line = b.full;
  }
  return line ? '<div class="src">' + esc(line) + '</div>' : '';
}

function qBadges(l, q) {
  var a = lessonSkillLabel(l), b = qTypeLabel(q);
  var html = '';
  if (a && a !== b) html += '<span class="chip skill" dir="auto">' + esc(a) + '</span>';
  if (b) html += '<span class="chip skill" dir="auto">' + esc(b) + '</span>';
  return html;
}
function qTypeLabel(q) {
  if (!q) return '';
  var t = q.type_ar || typeLabel(q.type);
  return t ? String(t) : '';
}
function qTypeBadge(q) {
  var t = qTypeLabel(q);
  return t ? '<span class="chip skill" dir="auto">' + esc(t) + '</span>' : '';
}
function typeFKey(kind, a, b) { return kind + ':' + a + (b ? '/' + b : ''); }
function typeFilterOf(k) { return (PROGRESS.typeF && PROGRESS.typeF[k]) || ''; }
function setTypeFilter(k, t) {
  if (!PROGRESS.typeF || typeof PROGRESS.typeF !== 'object') PROGRESS.typeF = {};
  if (t) PROGRESS.typeF[k] = t; else delete PROGRESS.typeF[k];
  saveProgress();
}
function typeChipsHtml(base, key, qs) {
  var cnt = {}, total = qs.length;
  qs.forEach(function (q) { if (q && q.type) cnt[q.type] = (cnt[q.type] || 0) + 1; });
  var list = TYPE_ORDER.filter(function (t) { return cnt[t]; });
  if (!list.length) return '';
  var cur = typeFilterOf(key);
  var html = '<div class="filters types">';
  html += '<a class="chip' + (!cur ? ' on' : '') + '" href="' + base + '/t/0">كل الأنواع <span class="cnt">(' + ar(total) + ')</span></a>';
  list.forEach(function (t) {
    html += '<a class="chip' + (cur === t ? ' on' : '') + '" href="' + base + '/t/' + encodeURIComponent(t) + '">' +
      esc(typeLabel(t)) + ' <span class="cnt">(' + ar(cnt[t]) + ')</span></a>';
  });
  return html + '</div>';
}
function applyType(kind, a, b, t) {
  var tv = (!t || t === '0') ? '' : decodeURIComponent(t);
  setTypeFilter(typeFKey(kind, a, kind === 'exam' ? null : b), tv);
  if (kind === 'l') {
    var sub = subjectById(a), l = sub ? lessonById(sub, b) : null;
    if (l) {
      var r = rec(a, l.id);
      if (r.attempt && !attemptFinished(r.attempt)) { r.attempt = null; saveProgress(); }
    }
  } else if (kind === 's') {
    var rs = sectionRec(a, b);
    if (rs.attempt && rs.attempt.items) {
      var done = rs.attempt.items.every(function (it) {
        var v = rs.attempt.picks[itemKey(it)];
        return v !== undefined && v !== null;
      });
      if (!done) { rs.attempt = null; saveProgress(); }
    }
  }
}
function grammarQs(sub) { return (sub && sub.grammar_questions) || []; }
function grammarQsOfRule(sub, rid) {
  return grammarQs(sub).filter(function (q) { return q && q.rule_id === rid; });
}
function grammarRule(sub, rid) {
  var all = ideasOf(sub).concat(cumOf(sub));
  var m = all.filter(function (r) { return r && r.id === rid; });
  return m.length ? m[0] : null;
}
function skillEntries(sub) { return (sub && sub.skills) || []; }
function skillQsAll(sub) { return (sub && sub.skill_questions) || []; }
function skillEntryById(sub, id) {
  var m = skillEntries(sub).filter(function (e) { return e && e.id === id; });
  return m.length ? m[0] : null;
}
function skillEntriesOf(sub, skill) {
  return skillEntries(sub).filter(function (e) { return e && e.skill === skill; });
}
function skillQsOfEntry(sub, id) {
  return skillQsAll(sub).filter(function (q) { return q && q.entry_id === id; });
}
function virtualLesson(sub, lid) {
  if (!sub || !lid) return null;
  if (lid.indexOf('gq/') === 0) {
    var rid = lid.slice(3);
    var r = grammarRule(sub, rid);
    var gqs = grammarQsOfRule(sub, rid);
    if (!r || !gqs.length) return null;
    return { id: lid, title: r.title_ar || r.title || rid, questions: gqs, skill: 'grammar', skill_ar: 'جرامر', virtual: true };
  }
  if (lid.indexOf('sk/') === 0) {
    var eid = lid.slice(3);
    var e = skillEntryById(sub, eid);
    var sqs = skillQsOfEntry(sub, eid);
    if (!e || !sqs.length) return null;
    return { id: lid, title: e.title_ar || e.title || eid, questions: sqs, skill: e.skill, virtual: true };
  }
  return null;
}
function virtualGroups(sub) {
  var out = [];
  grammarQs(sub).forEach(function (q) {
    if (q && q.rule_id && !out.some(function (x) { return x.id === 'gq/' + q.rule_id; })) out.push({ id: 'gq/' + q.rule_id });
  });
  skillEntries(sub).forEach(function (e) {
    if (e && e.id && skillQsOfEntry(sub, e.id).length) out.push({ id: 'sk/' + e.id });
  });
  return out;
}
function grammarRuleHome(sub, rid) {
  var inCum = cumOf(sub).some(function (r) { return r.id === rid; });
  return inCum ? '#/s/' + sub.id + '/cum' : '#/ideas/' + sub.id + '/sk/grammar';
}
function virtualHome(sub, lid) {
  if (lid.indexOf('gq/') === 0) return grammarRuleHome(sub, lid.slice(3));
  if (lid.indexOf('sk/') === 0) return '#/s/' + sub.id + '/e/' + encodeURIComponent(lid.slice(3));
  return '#/s/' + sub.id;
}

function subjectStats(sub) {
  var lessons = allLessons(sub);
  var totalQ = 0, answered = 0, ready = 0;
  lessons.forEach(function (l) {
    var qs = questionsOf(l);
    if (qs.length) ready++;
    totalQ += qs.length;
    var r = PROGRESS[recKey(sub.id, l.id)];
    if (r && r.answers) {
      Object.keys(r.answers).forEach(function (k) {
        if (r.answers[k] !== null && r.answers[k] !== undefined) answered++;
      });
    }
  });
  totalQ += grammarQs(sub).length + skillQsAll(sub).filter(function (q) { return curTerm() === 1 || skillShared(q && q.type); }).length;
  var gpfx = sub.id + termSuffix();
  Object.keys(PROGRESS).forEach(function (k) {
    if (k.indexOf(gpfx + '/gq/') !== 0 && k.indexOf(gpfx + '/sk/') !== 0) return;
    var gr = PROGRESS[k];
    if (gr && gr.answers) Object.keys(gr.answers).forEach(function (x) {
      if (gr.answers[x] !== null && gr.answers[x] !== undefined) answered++;
    });
  });
  var secsNow = sectionsOf(sub).filter(function (sec) {
    return (sec.lessons || []).some(function (l) { return inTerm(sub, l); });
  }).length;
  return { lessons: lessons.length, ready: ready, totalQ: totalQ, answered: answered, sections: secsNow };
}

/* ---------- chrome ---------- */
function setTop(show, title, sub) {
  if (!show) { topbar.hidden = true; return; }
  topbar.hidden = false;
  topTitle.textContent = title || '';
  topSub.textContent = sub || '';
  topTitle.dir = 'auto'; topSub.dir = 'auto';
}
backBtn.addEventListener('click', function () {
  var up = upHash();
  if (up) { go(up); return; }
  history.back();
});
var homeBtn = document.getElementById('homeBtn');
if (homeBtn) homeBtn.addEventListener('click', function () { go('#/'); });

/* ---------- routing ---------- */
function parts() {
  return location.hash.replace(/^#/, '').split('/').filter(Boolean);
}
function go(hash) { location.hash = hash; }
/* action routes (again / go / leave) must not leave a history entry behind,
   otherwise the back button lands on the action and the app bounces forward again */
function replaceGo(hash) {
  var h = String(hash || '').replace(/^#/, '');
  try { location.replace('#' + h); } catch (e) { location.hash = h; }
}
/* one level up from wherever the student is: the parent screen, always */
function upHash() {
  var p = parts();
  if (!p.length) return null;
  if (p[0] === 's' && p[1]) {
    var sub = subjectById(p[1]);
    if (p[2] === 'l' && p[3] && sub) {
      if (p[3].indexOf('gq/') === 0 || p[3].indexOf('sk/') === 0) return virtualHome(sub, p[3]);
      /* inside a question, a result or a filter the parent is the lesson itself */
      if (p[4]) return '#/s/' + p[1] + '/l/' + p[3];
      var sec = sectionOfLesson(sub, p[3]);
      return sec ? '#/s/' + p[1] + '/se/' + sec.id : '#/s/' + p[1];
    }
    if (p[2] === 'c' && p[3]) return '#/s/' + p[1] + '/cum';
    /* inside a section drill or the section picker the parent is the section */
    if (p[2] === 'se' && p[3] && p[4]) return '#/s/' + p[1] + '/se/' + p[3];
    if (p[2] === 'e' && p[3] && sub) {
      var ent = skillEntryById(sub, decodeURIComponent(p[3]));
      return ent && ent.skill ? '#/s/' + p[1] + '/sk/' + encodeURIComponent(ent.skill) : '#/s/' + p[1];
    }
    return '#/';
  }
  if (p[0] === 'vq' && p[1] && p[2] && p[3]) {
    var subV = subjectById(p[1]);
    return subV ? virtualHome(subV, p[2] + '/' + decodeURIComponent(p[3])) : '#/';
  }
  if (p[0] === 'mistakes') return p.length > 1 ? '#/mistakes' : '#/';
  if (p[0] === 'exam') return p[1] ? '#/exam' : '#/';
  return '#/';
}
/* opened straight on a lesson or a question? put the home screen underneath it
   in the history so the phone's back button leaves the screen instead of the app */
function seedHomeEntry() {
  var h = location.hash;
  if (!h || h === '#' || h === '#/') return;
  try {
    history.replaceState(null, '', location.pathname + location.search);
    history.pushState(null, '', h);
  } catch (e) {}
}

function render() {
  if (!DATA) return;
  if (CUR_AUDIO) { try { CUR_AUDIO.pause(); } catch (e) {} CUR_AUDIO = null; }
  applyArPref();
  stopExamClock();
  var p = parts();
  if (p[0] === 's' && p[2] === 'l' && p[4] === 'again') {
    var subA = subjectById(p[1]), lesA = lessonById(subA, p[3]);
    if (subA && lesA) startAttempt(subA, lesA);
    return replaceGo('#/s/' + p[1] + '/l/' + p[3] + '/q/0');
  }
  if (p[0] === 's' && p[2] === 'l' && p[4] === 'q') return renderQuestion(p[1], p[3], parseInt(p[5], 10) || 0);
  if (p[0] === 's' && p[2] === 'l' && p[4] === 'r') return renderResult(p[1], p[3]);
  if (p[0] === 's' && p[2] === 'l' && p[4] === 't') { applyType('l', p[1], p[3], p[5]); return renderLesson(p[1], p[3]); }
  if (p[0] === 's' && p[2] === 'l') return renderLesson(p[1], p[3]);
  if (p[0] === 's' && p[2] === 'se' && p[4] === 'c' && p[5] === 'again') {
    var subC = subjectById(p[1]), secC = sectionById(subC, p[3]);
    if (subC && secC) startSectionAttempt(subC, secC);
    return replaceGo('#/s/' + p[1] + '/se/' + p[3] + '/c/q/0');
  }
  if (p[0] === 'vq') {
    if (p[4] === 'q') return renderVQ(p[1], p[2], decodeURIComponent(p[3] || ''), parseInt(p[5], 10) || 0);
    return renderVQ(p[1], p[2], decodeURIComponent(p[3] || ''), 0);
  }
  if (p[0] === 's' && p[2] === 'se' && p[4] === 't') { applyType('s', p[1], p[3], p[5]); return renderLessons(p[1], p[3]); }
  if (p[0] === 's' && p[2] === 't') { applyType('s', p[1], SUBJ_SCOPE, p[3]); return renderLessons(p[1]); }
  if (p[0] === 's' && p[2] === 'sk' && p[3]) return renderSkillEntries(p[1], p[3]);
  if (p[0] === 's' && p[2] === 'e' && p[3]) return renderSkillEntry(p[1], decodeURIComponent(p[3]));
  if (p[0] === 's' && p[2] === 'se' && p[4] === 'c' && p[5] === 'q') return renderCumQuestion(p[1], p[3], parseInt(p[6], 10) || 0);
  if (p[0] === 's' && p[2] === 'se' && p[4] === 'c' && p[5] === 'r') return renderCumResult(p[1], p[3]);
  if (p[0] === 's' && p[2] === 'se' && p[4] === 'pick') return renderSecPicker(p[1], p[3]);
  if (p[0] === 's' && p[2] === 'c' && p[3] === 'again') {
    var subJ = subjectById(p[1]);
    if (subJ) startScopeAttempt(subJ, subjectScope(subJ));
    return replaceGo('#/s/' + p[1] + '/c/q/0');
  }
  if (p[0] === 's' && p[2] === 'c' && p[3] === 'q') return renderCumQuestion(p[1], SUBJ_SCOPE, parseInt(p[4], 10) || 0);
  if (p[0] === 's' && p[2] === 'c' && p[3] === 'r') return renderCumResult(p[1], SUBJ_SCOPE);
  if (p[0] === 's' && p[2] === 'pick') return renderSecPicker(p[1], SUBJ_SCOPE);
  if (p[0] === 's' && p[2] === 'cum') return renderCum(p[1]);

  if (p[0] === 's' && p[2] === 'se' && p[4] === 'y') { setYearFilter(p[5]); return renderLessons(p[1], p[3]); }
  if (p[0] === 's' && p[2] === 'se') return renderLessons(p[1], p[3]);
  if (p[0] === 's') return renderLessons(p[1]);
  if (p[0] === 'mistakes') {
    if (p[1] === 'again') { startBoxAttempt(); return replaceGo('#/mistakes/q/0'); }
    if (p[1] === 'q') return renderBoxQuestion(parseInt(p[2], 10) || 0);
    if (p[1] === 'r') return renderBoxResult();
    return renderMistakes();
  }
  if (p[0] === 'ideas') {
    if (p[2] === 'y') { setIdeasYear(p[3]); return renderIdeas(p[1] || null, null, null); }
    if (p[2] === 'se' && p[3] && p[4] === 'y') { setIdeasYear(p[5]); return renderIdeas(p[1] || null, p[3], null); }
    if (p[2] === 'sk' && p[3] && p[4] === 'y') { setIdeasYear(p[5]); return renderIdeas(p[1] || null, null, decodeURIComponent(p[3])); }
    if (p[2] === 'sk' && p[3]) { return renderIdeas(p[1] || null, null, decodeURIComponent(p[3])); }
    return renderIdeas(p[1] || null, (p[2] === 'se' && p[3]) ? p[3] : null, null);
  }
  if (p[0] === 'term') { setTerm(parseInt(p[1], 10) || 1); return renderSubjects(); }
  if (p[0] === 'plan') return renderPlan();
  if (p[0] === 'exam') {
    if (p[1] === 's' && p[2] && p[3] === 't') { applyType('exam', p[2], null, p[4]); return renderExamScopes(p[2]); }
    if (p[1] === 's' && p[2] && p[3] === 'y') { setYearFilter(p[4]); return renderExamScopes(p[2]); }
    if (p[1] === 's' && p[2]) return renderExamScopes(p[2]);
    if (p[1] === 'go' && p[2]) { startExam(p[2], p[3] || null); return replaceGo('#/exam/run/q/0'); }
    if (p[1] === 'run' && p[2] === 'q') return renderExamQuestion(parseInt(p[3], 10) || 0);
    if (p[1] === 'run' && p[2] === 'r') return renderExamResult();
    if (p[1] === 'leave') { clearExam(); return replaceGo('#/exam'); }
    return renderExamHome();
  }
  return renderSubjects();
}
window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); fadeIn(); });

/* ---------- screens ---------- */
function termStats(sub, t) {
  var ls = lessonsOfTerm(sub, t);
  var own = 0, ownQ = 0, shL = 0, shQ = 0, done = 0;
  ls.forEach(function (l) {
    var n = questionsOf(l).length;
    if (t === 2 && lessonShared(sub, l)) { shL++; shQ += n; }
    else { own++; ownQ += n; }
    var r = PROGRESS[recKey(sub.id, l.id)];
    if (r && r.answers) {
      Object.keys(r.answers).forEach(function (k) {
        if (r.answers[k] !== null && r.answers[k] !== undefined) done++;
      });
    }
  });
  var ide = 0, shIde = 0;
  ideasOf(sub).forEach(function (r) {
    if (ruleShared(r) || !!(r && r.shared)) shIde++;
    else if (termOfIdea(sub, r) === t) ide++;
  });
  return { lessons: own, totalQ: ownQ, answered: done, ideas: ide, sharedIdeas: shIde,
           sharedLessons: shL, sharedLessonQ: shQ, sharedQ: sharedQsOf(sub) };
}
function renderSubjectsTerm2() {
  setTop(false);
  var GLYPHS = { history: '📜', programming: '💻', arabic: '📖', english: '🔤' };
  var any = false;
  var html = '<div class="hero"><h1>' + esc((DATA.meta && DATA.meta.title) || 'تانية بكالوريا') + '</h1>';
  html += '<p class="track">الترم الثاني</p>';
  html += '<p class="sub">مواد الترم التاني لوحدها: دروسها وأسئلتها وأفكارها، وتقدمك فيها منفصل عن الترم الأول.</p></div>';
  html += '<div class="card"><div class="btnrow"><a class="btn ghost" href="#/term/1">رجوع للترم الأول</a></div></div>';
  html += '<h2 class="section">مواد الترم التاني</h2><div class="list">';
  (DATA.subjects || []).forEach(function (sub) {
    var st = termStats(sub, 2);
    if (st.lessons || st.totalQ || st.ideas || st.sharedLessons || st.sharedIdeas) any = true;
    var bits = [];
    if (st.lessons) bits.push(ar(st.lessons) + ' درس');
    if (st.totalQ) bits.push(ar(st.totalQ) + ' سؤال');
    if (st.sharedLessons) bits.push(ar(st.sharedLessons) + ' درس و' + ar(st.sharedLessonQ) + ' سؤال تراكمي (مشترك)');
    if (st.sharedQ) bits.push(ar(st.sharedQ) + ' سؤال قواعد ومهارات (مشترك)');
    if (st.ideas) bits.push(ar(st.ideas) + ' فكرة');
    if (st.sharedIdeas) bits.push(ar(st.sharedIdeas) + ' فكرة تراكمية');
    if (!bits.length) bits.push('قريب');
    html += '<a class="card subject" href="#/s/' + esc(sub.id) + '">';
    html += '<div class="glyph">' + esc(GLYPHS[sub.id] || sub.name.slice(0, 1)) + '</div>';
    html += '<div class="body"><div class="name" dir="auto">' + esc(sub.name) + '</div>';
    html += '<div class="meta">' + metaLine(bits) + '</div></div></a>';
  });
  html += '</div>';
  if (!any) {
    html += '<div class="card"><div class="empty"><div class="big">الترم التاني — قريب</div>' +
      'محتوى الترم التاني لسه مش متنزل. أول ما يوصل هتلاقي هنا كل مادة بدروسها وأسئلتها وأفكارها لوحدها.</div></div>';
  }
  html += '<div class="card"><div class="btnrow"><a class="btn ghost" href="#/term/1">رجوع للترم الأول</a></div></div>';
  view.innerHTML = html;
}

function renderSubjects() {
  if (curTerm() === 2) return renderSubjectsTerm2();
  setTop(false);
  var html = '';
  html += '<div class="hero"><h1>' + esc((DATA.meta && DATA.meta.title) || 'تانية بكالوريا') + '</h1>';
  html += '<p class="track">' + esc((DATA.meta && DATA.meta.track) || '') + '</p>';
  html += '<p class="sub">أهم أفكار كل درس، وأسئلة تدريب بشرح، وتصحيح فوري.</p></div>';

  html += '<div id="installSlot"></div>';

  if (offlineCopy) {
    html += '<div class="card"><p class="note">مفيش نت دلوقتي، وده المحتوى المحفوظ على جهازك.</p></div>';
  }

  var boxN = mistakeList().length;
  html += '<div class="list">';
  html += '<a class="card subject" href="#/mistakes"><div class="glyph">🗂️</div><div class="body">' +
    '<div class="name">صندوق الأخطاء</div>' +
    '<div class="meta">' + metaLine([boxN ? ar(boxN) + ' سؤال محتاج مراجعة' : 'فاضي دلوقتي']) + '</div>' +
    (boxN ? '<div class="badge">' + ar(boxN) + '</div>' : '') + '</div></a>';
  html += '<a class="card subject" href="#/exam"><div class="glyph">⏱️</div><div class="body">' +
    '<div class="name">امتحان بالوقت</div>' +
    '<div class="meta">' + metaLine(['20 سؤال في 30 دقيقة', examHistory().filter(function (h) { return (h.term || 1) === curTerm(); }).length ? ar(examHistory().filter(function (h) { return (h.term || 1) === curTerm(); }).length) + ' امتحان خلصته' : 'لسه ما عملتش امتحان']) + '</div></div></a>';
  html += '<a class="card subject" href="#/ideas"><div class="glyph">💡</div><div class="body">' +
    '<div class="name">أهم الأفكار</div>' +
    '<div class="meta">' + metaLine([allIdeas().length + ' قاعدة ثابتة', 'صفحة لكل مادة وصفحة مجمعة']) + '</div></div></a>';
  html += '</div>';
  html += '<h2 class="section">المواد</h2><div class="list">';
  (DATA.subjects || []).forEach(function (sub) {
    var st = subjectStats(sub);
    var hasContent = st.totalQ > 0;
    var bits = [];
    if (sub.term) bits.push('الترم ' + (sub.term === 1 ? 'الأول' : 'التاني'));
    if (st.sections) bits.push(ar(st.sections) + ' أقسام');
    if (st.lessons) {
      bits.push(ar(st.lessons) + ' درس');
      if (hasContent) {
        bits.push(ar(st.totalQ) + ' سؤال');
        bits.push(st.answered ? ar(st.answered) + ' متحل' : 'لسه ما بدأتش');
      }
    }
    if (!hasContent) bits.push('المحتوى لسه مش جاهز');
    var meta = metaLine(bits);
    var pct = st.totalQ ? Math.round(st.answered / st.totalQ * 100) : 0;
    html += '<a class="card subject" href="#/s/' + esc(sub.id) + '">';
    var GLYPHS = { history: '📜', programming: '💻', arabic: '📖', english: '🔤' };
    html += '<div class="glyph">' + esc(GLYPHS[sub.id] || sub.name.slice(0, 1)) + '</div>';
    html += '<div class="body"><div class="name" dir="auto">' + esc(sub.name) + '</div>';
    html += '<div class="meta">' + meta + '</div>';
    if (st.totalQ) html += '<div class="bar"><i style="width:' + pct + '%"></i></div>';
    html += '</div></a>';
  });
  var t2q = 0, t2l = 0, t2s = 0;
  (DATA.subjects || []).forEach(function (sub) {
    var s2 = termStats(sub, 2);
    t2q += s2.totalQ; t2l += s2.lessons; t2s += s2.sharedQ;
  });
  html += '<a class="card subject" href="#/term/2"><div class="glyph">🌙</div><div class="body">' +
    '<div class="name">الترم الثاني</div>' +
    '<div class="meta">' + metaLine([(t2l || t2q) ? (ar(t2l) + ' درس · ' + ar(t2q) + ' سؤال')
      : (t2s ? ar(t2s) + ' سؤال قواعد ومهارات جاهز' : 'قريب'), 'مواد الترم التاني لوحدها']) + '</div></div></a>';
  html += '</div>';

  var pl = planGet();
  if (pl) {
    var pst = planState();
    html += '<a class="card" href="#/plan" style="margin-top:14px"><div class="body"><div class="name">خطة المذاكرة</div><div class="meta wrap">' +
      metaLine([pst.today.length ? 'النهارده: ' + pst.today[0].sub.name + ' — ' + pst.today[0].lesson.title : 'مفيش دروس فاضلة',
                daysWord(pst.daysLeft)]) + '</div></div></a>';
  } else {
    html += '<p class="planlink"><a href="#/plan">عايز خطة مذاكرة لتاريخ الامتحان؟</a></p>';
  }
  if (DATA.meta && DATA.meta.note) {
    html += '<div class="card" style="margin-top:14px"><p class="note">' + esc(DATA.meta.note) + '</p></div>';
  }
  html += '<p class="foot">التقدم محفوظ على جهازك بس، ومفيش حساب ولا تسجيل دخول.<br><button class="dismiss" id="resetAll" style="background:none;border:none;color:var(--muted);font:inherit;font-size:12px;text-decoration:underline;cursor:pointer;padding:0">مسح كل التقدم</button></p>';

  view.innerHTML = html;
  renderInstallSlot();
  var ra = document.getElementById('resetAll');
  if (ra) ra.addEventListener('click', function () {
    if (confirm('هتمسح كل تقدمك في كل المواد. متأكد؟')) {
      PROGRESS = {}; saveProgress(); render();
    }
  });
}

function cumCardHtml(sub, scope, base, isSubject) {
  var label = isSubject ? 'المادة' : 'القسم';
  var fih = isSubject ? 'المادة فيها ' : 'القسم فيه ';
  var head = '<div class="card"><h2>' +
    (isSubject ? 'تدريب تراكمي — أسئلة من كل دروس المادة'
               : 'تدريب تراكمي — أسئلة من كل دروس ' + esc(sectionTitle(scope) || 'القسم')) + '</h2>';
  var pool = scopePool(sub, scope);
  if (!pool.length) {
    var selNow = pickedIds(sub.id, scope.id);
    var emptyMsg = (selNow && selNow.length)
      ? 'الدروس اللي اخترتها للتدريب التراكمي مش في السنة اللي معروضة دلوقتي. غيّر فلتر السنة أو اختار دروس من السنة دي.'
      : 'مفيش دروس مختارة للتدريب التراكمي في ' + label + ' ده. اختار الدروس اللي عايز تراجعها.';
    return head + '<p class="note">' + emptyMsg + '</p>' +
      '<div class="btnrow"><a class="btn" href="' + base + '/pick">اختار الدروس</a></div></div>';
  }
  var recA = sectionRec(sub.id, scope.id).attempt;
  var shim = recA ? { qs: recA.items.map(itemKey), picks: recA.picks } : null;
  var pickN = sectionTarget(pool.length);
  var done = scopeAnsweredCount(sub, scope);
  var chosenLessons = pickedLessons(sub, scope).length;
  var totalLessons = scopeLessons(sub, scope).length;
  var html = head;
  var skey = typeFKey('s', sub.id, scope.id);
  html += typeChipsHtml(base, skey, scopePool(sub, scope, true).map(function (it) {
    var l = lessonById(sub, it.lid);
    return l ? questionsOf(l)[it.qi] : null;
  }).filter(function (q) { return !!q; }));
  html += '<p class="meta">' + metaLine([ar(pool.length) + ' سؤال من ' + pickedWord(chosenLessons) +
    (chosenLessons < totalLessons ? ' (' + fih + ar(totalLessons) + ')' : '')]) + '</p>';
  html += '<p class="note" style="font-size:13px">' +
    (pool.length < pickN
      ? 'الأسئلة المتاحة أقل من ' + ar(sectionTarget(999)) + '، فهناخدها كلها في كل محاولة بترتيب مختلف.'
      : 'بنختار منهم ' + ar(pickN) + ' كل مرة بترتيب مختلف، وبيجيب اللي لسه ما حلّتوش الأول.') +
    (done ? ' حلّيت ' + ar(done) + ' منهم لحد دلوقتي.' : '') + '</p>';
  html += '<div class="btnrow"><a class="btn ghost" href="' + base + '/pick">اختار الدروس</a></div>';
  if (shim && !attemptFinished(shim)) {
    html += '<div class="btnrow"><a class="btn" href="' + base + '/c/q/' + ar(recA.pos) + '">كمّل التدريب</a></div>';
  } else {
    html += '<div class="btnrow"><a class="btn" href="' + base + '/c/again">ابدأ تدريب تراكمي</a></div>';
  }
  if (shim && attemptFinished(shim)) {
    html += '<div class="btnrow"><a class="btn ghost" href="' + base + '/c/r">شوف نتيجة آخر محاولة</a></div>';
  }
  return html + '</div>';
}

function renderSections(sid) {
  var sub = subjectById(sid);
  if (!sub) { go('#/'); return; }
  setTop(true, sub.name, termName() + ' · الأقسام');
  var secs = sectionsOf(sub).filter(function (sec) {
    return (sec.lessons || []).some(function (l) { return inTerm(sub, l); });
  });
  if (curTerm() === 2) {
    secs = secs.filter(function (sec) { return !secShared(sec); })
               .concat(secs.filter(function (sec) { return secShared(sec); }));
  }
  var html = '';
  var skGroups = (curTerm() === 1 ? TYPE_ORDER : TYPE_ORDER.filter(skillShared))
    .filter(function (t) { return skillEntriesOf(sub, t).length; });
  var sharedHere = !!(skGroups.length || cumOf(sub).length);
  if (!secs.length) {
    if (curTerm() !== 2 || !sharedHere) {
      html += '<div class="card"><div class="empty"><div class="big">' + (curTerm() === 2 ? 'الترم التاني — قريب' : 'المحتوى لسه مش جاهز') + '</div>' +
        (curTerm() === 2
          ? 'محتوى ' + esc(sub.name) + ' للترم التاني لسه مش متنزل. هتلاقي هنا دروسه وأسئلته وأفكاره أول ما يوصل.'
          : 'مفيش أقسام متضافة للمادة دي لحد دلوقتي.') + '</div></div>';
      html += '<div class="card"><div class="btnrow"><a class="btn ghost" href="#/term/1">رجوع للترم الأول</a></div></div>';
      view.innerHTML = html;
      return;
    }
    html += '<div class="card"><div class="empty"><div class="big">دروس الترم التاني — قريب</div>' +
      'دروس ' + esc(sub.name) + ' للترم التاني لسه مش متنزلة. اللي تحت ده محتوى مشترك بين الترمين: قواعد الكتاب والقواعد التراكمية والمهارات.' +
      '</div></div>';
  }
  if (sub.note && curTerm() === 1) html += '<div class="card"><p class="note" style="font-size:13.5px">' + esc(sub.note) + '</p></div>';
  if (sub.note_t2 && curTerm() === 2) html += '<div class="card"><p class="note" style="font-size:13.5px" dir="auto">' + esc(sub.note_t2) + '</p></div>';
  if ((curTerm() === 2 || (secs.length && allLessons(sub).length)) && scopePool(sub, subjectScope(sub)).length) {
    html += cumCardHtml(sub, subjectScope(sub), '#/s/' + esc(sub.id), true);
  }
  html += '<div class="list">';
  secs.forEach(function (sec, i) {
    var lessons = (sec.lessons || []).filter(function (l) { return inTerm(sub, l); });
    var totalQ = 0, answered = 0;
    lessons.forEach(function (l) {
      totalQ += questionsOf(l).length;
      var r = PROGRESS[recKey(sub.id, l.id)];
      if (r && r.answers) {
        Object.keys(r.answers).forEach(function (k) {
          if (r.answers[k] !== null && r.answers[k] !== undefined) answered++;
        });
      }
    });
    var pct = totalQ ? Math.round(answered / totalQ * 100) : 0;
    var meta = metaLine([ar(lessons.length) + ' درس', totalQ ? ar(totalQ) + ' سؤال' : 'المحتوى لسه مش جاهز', totalQ ? (answered ? ar(answered) + ' متحل' : 'لسه ما بدأتش') : '']);
    html += '<a class="card lesson" href="#/s/' + esc(sub.id) + '/se/' + esc(sec.id) + '">';
    html += '<div class="num">' + ar(i + 1) + '</div>';
    html += '<div class="body"><div class="title" dir="auto">' + esc(sectionTitle(sec) || sec.id) + '</div>';
    if (secShared(sec) && curTerm() === 2) html += '<div class="meta" style="font-size:12.5px;color:var(--muted)">تراكمي — نفس دروس الترم الأول، مش محتوى جديد</div>';
    if (sec.summary) html += '<div class="meta" style="font-size:12.5px;color:var(--muted)" dir="auto">' + esc(sec.summary) + '</div>';
    html += '<div class="meta">' + meta + '</div>';
    if (totalQ) html += '<div class="bar"><i style="width:' + pct + '%"></i></div>';
    html += '</div></a>';
  });
  html += '</div>';
  if (skGroups.length) {
    html += '<h2 class="section">مهارات</h2><div class="list">';
    skGroups.forEach(function (t) {
      var en = skillEntriesOf(sub, t).length;
      var qn = skillQsAll(sub).filter(function (q) { return q && q.type === t; }).length;
      html += '<a class="card lesson" href="#/s/' + esc(sub.id) + '/sk/' + esc(t) + '">';
      html += '<div class="body"><div class="title">مهارات ' + esc(typeLabel(t)) + '</div>';
      html += '<div class="meta">' + metaLine([ar(en) + ' مدخل', qn ? ar(qn) + ' سؤال' : 'مفيش أسئلة']) + '</div>';
      html += '</div></a>';
    });
    html += '</div>';
  }
  html += '<div class="list">';
  if (cumOf(sub).length) {
    var cumN = cumOf(sub).length;
    var cumYrs = CUM_YEARS.filter(function (y) {
      return cumOf(sub).some(function (r) { return r.year === y; });
    });
    html += '<a class="card lesson" href="#/s/' + esc(sub.id) + '/cum">';
    html += '<div class="num">' + ar(secs.length + 1) + '</div>';
    html += '<div class="body"><div class="title">قواعد تراكمية</div>';
    html += '<div class="meta">' + metaLine([ar(cumN) + ' قاعدة', cumYrs.join(' · ')]) + '</div>';
    html += '</div></a>';
  }
  html += '</div>';
  view.innerHTML = html;
}

function renderLessons(sid, secId) {
  var sub = subjectById(sid);
  if (!sub) { go('#/'); return; }
  if (sectionsOf(sub).length && !secId) return renderSections(sid);
  var sec = secId ? sectionById(sub, secId) : null;
  if (secId && !sec) { go('#/s/' + sid); return; }
  var headTitle = sec ? (sectionTitle(sec) || sub.name) : sub.name;
  var headSub = sec ? sub.name : (sub.term ? ('الترم ' + (sub.term === 1 ? 'الأول' : 'التاني') + ' · الدروس') : 'الدروس');
  setTop(true, headTitle, headSub);
  var lessons = sec ? (sec.lessons || []) : (sub.lessons || []);
  lessons = lessons.filter(function (l) { return inTerm(sub, l); });
  var scoped = sec ? yearScopedSection(sec) : false;
  if (scoped) lessons = lessons.filter(function (l) { return inYear(l); });
  var html = '';
  if (scoped) {
    html += '<div class="card">' + yearChipsHtml('#/s/' + esc(sub.id) + '/se/' + esc(sec.id), '', yearsOfLessons(sec.lessons)) +
      '<p class="note">' + yearScopeNote(sec) + '</p></div>';
  }
  if (!lessons.length) {
    html += '<div class="card"><div class="empty"><div class="big">' + (scoped && yearFilter() ? 'مفيش محتوى للسنة دي لسه' : 'المحتوى لسه مش جاهز') + '</div>' +
            (scoped && yearFilter() ? 'مفيش دروس لسه في ' + esc(yearName(yearFilter())) + ' جوه القسم ده. جرّب «كل السنين».'
              : (sec ? 'مفيش دروس متضافة للقسم ده لحد دلوقتي.' : 'مفيش دروس متضافة للمادة دي لحد دلوقتي.')) + '</div></div>';
    view.innerHTML = html;
    return;
  }
  if (!sec && sub.note) html += '<div class="card"><p class="note" style="font-size:13.5px">' + esc(sub.note) + '</p></div>';
  if (sec && sec.summary) html += '<div class="card"><p class="note" style="font-size:13.5px" dir="auto">' + esc(sec.summary) + '</p></div>';
  if (sec) {
    html += cumCardHtml(sub, sec, '#/s/' + esc(sub.id) + '/se/' + esc(sec.id), false);
  } else {
    html += cumCardHtml(sub, subjectScope(sub), '#/s/' + esc(sub.id), true);
  }
  var lastUnit = null;
  lessons.forEach(function (l, i) {
    if (l.unit && l.unit !== lastUnit) {
      lastUnit = l.unit;
      html += '<div class="unit">' + esc(unitLabel(l.unit)) + '</div>';
    }
    var qs = questionsOf(l);
    var r = PROGRESS[recKey(sub.id, l.id)];
    var answered = 0, right = 0;
    if (r && r.answers) {
      Object.keys(r.answers).forEach(function (k) {
        var v = r.answers[k];
        if (v === null || v === undefined) return;
        answered++;
        var q = qs[+k];
        if (q && typeof q.answer === 'number' && q.answer === v) right++;
      });
    }
    var chips = skillBadge(l);
    if (qs.length) {
      chips += '<span class="chip">' + ar(qs.length) + ' سؤال</span>';
      if (answered) chips += '<span class="chip gold">حلّيت ' + ar(answered) + '</span>';
    } else if (ideasOf(l).length) {
      chips += '<span class="chip off">أفكار بس — مفيش أسئلة</span>';
    } else {
      chips += '<span class="chip off">لسه مفيش محتوى</span>';
    }
    html += '<a class="card lesson" href="#/s/' + esc(sub.id) + '/l/' + esc(l.id) + '">';
    html += '<div class="num">' + ar(i + 1) + '</div>';
    html += '<div class="body"><div class="title" dir="auto">' + esc(l.title) + '</div>';
    html += '<div class="meta">' + chips + '</div></div></a>';
  });
  if (sub.next) {
    html += '<a class="card" style="margin-top:14px" href="#/s/' + esc(sub.next.id) + '"><div class="body"><div class="name" style="font-weight:700;font-size:15.5px">' + esc(sub.next.label) + '</div><div class="meta" style="font-size:13px;color:var(--muted)">كمّل منهج التاريخ</div></div></a>';
  }
  view.innerHTML = html;
}

/* ---------- lesson audio (اسمع الشرح) ---------- */
var AUDIO_RATE_KEY = 'bacAudioRate';
var CUR_AUDIO = null;
function audioRate() {
  var v = 1;
  try { v = parseFloat(sessionStorage.getItem(AUDIO_RATE_KEY) || '1'); } catch (e) {}
  return (v === 1.25 || v === 1.5) ? v : 1;
}
function setAudioRate(r) { try { sessionStorage.setItem(AUDIO_RATE_KEY, String(r)); } catch (e) {} }
function audioFor(lesson) {
  var m = (DATA.meta && DATA.meta.audio) || {};
  return (lesson && m[lesson.id]) || '';
}
function audioCardHtml(lesson) {
  var src = audioFor(lesson);
  if (!src) return '';
  var r = audioRate();
  var rates = [[1, '1×'], [1.25, '1.25×'], [1.5, '1.5×']];
  var html = '<div class="card audio" id="acard"><div class="arow">' +
    '<button class="abtn" id="aplay" type="button">▶ اسمع الشرح</button>' +
    '<span class="atime" id="atime" dir="ltr">0:00</span></div><div class="arates" id="arates">';
  rates.forEach(function (x) {
    html += '<button class="rate' + (r === x[0] ? ' on' : '') + '" data-rate="' + x[0] + '" type="button">' + x[1] + '</button>';
  });
  html += '</div><audio id="alesson" preload="metadata" src="' + esc(src) + '"></audio></div>';
  return html;
}
function bindAudio() {
  var a = document.getElementById('alesson');
  if (!a) return;
  CUR_AUDIO = a;
  var card = document.getElementById('acard');
  var btn = document.getElementById('aplay');
  var time = document.getElementById('atime');
  function fmt(t) {
    if (!isFinite(t) || t < 0) t = 0;
    t = Math.round(t);
    var m = Math.floor(t / 60), sec = t % 60;
    return m + ':' + (sec < 10 ? '0' + sec : String(sec));
  }
  function label() {
    btn.textContent = a.paused ? '▶ اسمع الشرح' : '⏸ وقف مؤقت';
    card.classList.toggle('playing', !a.paused);
    document.body.classList.toggle('audio-playing', !a.paused);
  }
  function clock() { time.textContent = fmt(a.currentTime) + ' / ' + fmt(a.duration); }
  a.playbackRate = audioRate();
  btn.addEventListener('click', function () {
    if (a.paused) { a.play().catch(function () {}); } else { a.pause(); }
    label();
  });
  a.addEventListener('timeupdate', clock);
  a.addEventListener('loadedmetadata', clock);
  a.addEventListener('durationchange', clock);
  a.addEventListener('play', label);
  a.addEventListener('pause', label);
  a.addEventListener('ended', function () { label(); });
  Array.prototype.forEach.call(document.querySelectorAll('#arates .rate'), function (b) {
    b.addEventListener('click', function () {
      var v = parseFloat(b.getAttribute('data-rate')) || 1;
      setAudioRate(v);
      a.playbackRate = v;
      Array.prototype.forEach.call(document.querySelectorAll('#arates .rate'), function (x) {
        x.classList.toggle('on', x === b);
      });
    });
  });
  label();
  clock();
}

/* the fixed book rules of a lesson's unit, shown at the end of the lesson */
function lessonUnitNo(lesson) {
  if (lesson && lesson.unit) return parseInt(lesson.unit, 10) || null;
  var m = /unit\s*(\d+)/i.exec((lesson && lesson.title) || '');
  return m ? parseInt(m[1], 10) : null;
}
function bookRulesOfUnit(sub, n) {
  if (!sub || !n) return [];
  var pre = 'u' + n + '-';
  return ideasOf(sub).filter(function (r) { return String(r.id || '').indexOf(pre) === 0; });
}

function renderLesson(sid, lid) {
  var sub = subjectById(sid), lesson = lessonById(sub, lid);
  if (!sub || !lesson) { go('#/'); return; }
  var lessonSec = sectionOfLesson(sub, lid);
  setTop(true, lesson.title, lessonSec ? (sectionTitle(lessonSec) || sub.name) : sub.name);
  var ideas = ideasOf(lesson), qs = questionsOf(lesson);
  var hasAr = !!lesson.summary_ar || qs.some(function (q) { return !!q.explain_ar; });
  var html = '';
  if (hasAr) {
    html += '<div class="btnrow artoggle"><button class="btn ghost' + (showAr() ? ' on' : '') + '" type="button" id="arToggle">' +
      (showAr() ? 'إخفاء العربي' : 'عرض العربي') + ' <span class="arbtn-sep">·</span> عربي / English</button></div>';
  }
  if (lesson.unit) html += '<div class="unit" style="margin-top:0">' + esc(unitLabel(lesson.unit)) + '</div>';
  var lsb = skillBadge(lesson);
  if (lsb) html += '<div class="skillrow">' + lsb + '</div>';
  if (lesson.page) {
    var partTxt = lesson.part ? ('الجزء ' + (lesson.part === 1 ? 'الأول' : 'التاني') + ' · ') : '';
    html += '<p class="note" style="margin:0 4px 10px">الدرس ده في الكتاب: ' + partTxt + 'ص ' + esc(ar(lesson.page)) + '</p>';
  }

  html += audioCardHtml(lesson);

  if (lesson.summary || lesson.summary_ar) {
    html += '<div class="card"><h2>خلاصة الدرس</h2>';
    if (lesson.summary) html += '<p dir="auto" style="color:var(--ink);font-size:15px">' + esc(lesson.summary) + '</p>';
    if (lesson.summary_ar) html += '<p class="arline arsummary" dir="auto">' + esc(lesson.summary_ar) + '</p>';
    html += '</div>';
  }

  html += '<div class="card"><h2>أهم الأفكار</h2>';
  if (ideas.length) {
    var ideasAr = Array.isArray(lesson.ideas_ar) ? lesson.ideas_ar : null;
    html += '<ol class="ideas">';
    ideas.forEach(function (t, i) {
      html += '<li dir="auto">' + esc(t) + (ideasAr && ideasAr[i] ? '<div class="arline aridea" dir="auto">' + esc(ideasAr[i]) + '</div>' : '') + '</li>';
    });
    html += '</ol>';
  } else {
    html += '<div class="empty"><div class="big">أفكار الدرس لسه متنزلتش</div>هنحطها هنا لما تتراجع.</div>';
  }
  if (lesson.source) html += '<p class="src">المصدر: ' + esc(lesson.source) + '</p>';
  html += '</div>';

  var passages = lesson.passages || (lesson.passage ? [lesson.passage] : []);
  passages.forEach(function (pg) {
    html += '<div class="card"><h2>' + esc(pg.title || 'النص') + '</h2>';
    html += '<div class="passage" dir="auto">' + esc(pg.text || '') + '</div>';
    if (pg.source) html += '<p class="src">' + esc(pg.source) + '</p>';
    html += '</div>';
  });

  if (qs.length) {
    var r = rec(sub.id, lesson.id);
    var answered = answeredKeys(r).length;
    var liveAttempt = r.attempt;
    var lkey = typeFKey('l', sub.id, lesson.id);
    var ltf = typeFilterOf(lkey);
    var lq = ltf ? qs.filter(function (q) { return (q.type || '') === ltf; }) : qs;
    var target = attemptTarget(lq.length);
    html += '<div class="card"><h2>التقييم الأسبوعي</h2>';
    html += typeChipsHtml('#/s/' + esc(sub.id) + '/l/' + esc(lesson.id), lkey, qs);
    html += '<p class="meta">' + metaLine([ar(lq.length) + (ltf ? ' سؤال ' + typeLabel(ltf) : ' سؤال في البنك'), 'حلّيت ' + ar(answered) + ' منهم']) + '</p>';
    if (lq.length < 5) {
      html += '<p class="note" style="font-size:13px">' + (ltf ? 'الأسئلة من النوع ده ' : 'بنك الدرس فيه ') + ar(lq.length) + (ltf ? ' سؤال بس دلوقتي، فالمحاولة بتجيبهم كلهم.' : ' أسئلة بس دلوقتي، فالمحاولة بتجيبهم كلهم.') + '</p>';
    } else {
      html += '<p class="note" style="font-size:13px">كل محاولة بتجيب ' + ar(target) + ' أسئلة عشوائية من البنك، وترتيب الاختيارات بيتخلط في كل محاولة.</p>';
    }
    if (liveAttempt && !attemptFinished(liveAttempt)) {
      html += '<div class="btnrow"><a class="btn" href="#/s/' + esc(sub.id) + '/l/' + esc(lesson.id) + '/q/' + ar(liveAttempt.pos) + '">كمّل المحاولة</a></div>';
    } else {
      html += '<div class="btnrow"><a class="btn" href="#/s/' + esc(sub.id) + '/l/' + esc(lesson.id) + '/again">' + (answered ? 'محاولة جديدة' : 'ابدأ الأسئلة') + '</a></div>';
    }
    if (liveAttempt && attemptFinished(liveAttempt)) {
      html += '<div class="btnrow"><a class="btn ghost" href="#/s/' + esc(sub.id) + '/l/' + esc(lesson.id) + '/r">شوف نتيجة آخر محاولة</a></div>';
    }
    html += '</div>';
  } else {
    html += '<div class="card"><h2>التقييم الأسبوعي</h2><div class="empty"><div class="big">لسه مفيش أسئلة للدرس ده</div>لسه مفيش أسئلة للدرس ده، وهتتضاف أول ما تبقى جاهزة.</div></div>';
  }
  if (lesson.video && lesson.video.url) {
    var vt = lesson.video.title || 'فيديو الدرس';
    var vc = lesson.video.channel ? (' — ' + lesson.video.channel) : '';
    html += '<a class="btn ghost" style="margin-top:4px" href="' + esc(lesson.video.url) + '" target="_blank" rel="noopener noreferrer">شوف الفيديو: ' + esc(vt) + esc(vc) + '</a>';
  }
  var uNo = lessonUnitNo(lesson);
  var uRules = bookRulesOfUnit(sub, uNo);
  if (uRules.length) {
    html += '<h2 class="section">قواعد الوحدة ' + ar(uNo) + ' الثابتة</h2>';
    html += '<p class="note" style="margin:0 4px 10px;font-size:13px">القواعد الثابتة اللي الوحدة دي بتتقفل بيها، وبتتسأل في الامتحان. دوس على أي قاعدة تتفتح لك بتفاصيلها وأسئلتها.</p>';
    uRules.forEach(function (r) { html += ruleCard(sub, r, false); });
    html += '<div class="btnrow"><a class="btn ghost" href="#/ideas/' + esc(sub.id) + '/sk/grammar">كل قواعد المنهج في مكان واحد</a></div>';
  }
  view.innerHTML = html;
  bindAudio();
  bindRuleToggles();
  var arBtn = document.getElementById('arToggle');
  if (arBtn) arBtn.addEventListener('click', function () { setShowAr(!showAr()); render(); });
}

function renderQuestion(sid, lid, pos) {
  var sub = subjectById(sid), lesson = lessonById(sub, lid);
  if (!sub || !lesson) { go('#/'); return; }
  var bank = questionsOf(lesson);
  if (!bank.length) { go('#/s/' + sid + '/l/' + lid); return; }
  var r = rec(sub.id, lesson.id);
  var a = attemptOf(sub, lesson, true);
  if (!a) { go('#/s/' + sid + '/l/' + lid); return; }
  if (pos >= a.qs.length) { go('#/s/' + sid + '/l/' + lid + '/r'); return; }
  a.pos = pos;
  saveProgress();

  var qi = a.qs[pos];
  var q = bank[qi];
  var order = (a.orders && a.orders[pos]) || q.options.map(function (_, i) { return i; });
  var chosen = a.picks[qi];
  var hasChosen = chosen !== undefined && chosen !== null;
  var hasKey = typeof q.answer === 'number';

  setTop(true, 'السؤال ' + ar(pos + 1) + ' من ' + ar(a.qs.length), lesson.title);
  var html = '<div class="card">';
  var originChip = originChipHtml(q);
  html += '<div class="qhead"><span>' + originChip + qBadges(lesson, q) + '</span><span>' + ar(pos + 1) + '/' + ar(a.qs.length) + '</span></div>';
  html += '<p class="qtext" dir="auto">' + esc(q.q) + '</p><ul class="opts">';
  order.forEach(function (oi, di) {
    var cls = 'opt';
    if (hasChosen) {
      if (hasKey && oi === q.answer) cls += ' correct';
      else if (oi === chosen) cls += ' wrong';
      else cls += ' dim';
    }
    html += '<li><button class="' + cls + '" type="button" data-oi="' + oi + '"' + (hasChosen ? ' disabled' : '') + '>' +
            '<span class="letter">' + esc(LETTERS[di] || (di + 1)) + '</span><span dir="auto">' + esc(q.options[oi]) + '</span></button></li>';
  });
  html += '</ul>';

  if (hasChosen) {
    var ok = hasKey && chosen === q.answer;
    var rightLetter = hasKey ? LETTERS[order.indexOf(q.answer)] : '';
    html += '<div class="feedback ' + (hasKey ? (ok ? 'ok' : 'bad') : '') + '">';
    if (hasKey) {
      html += '<div class="verdict ' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'إجابتك صح' : 'إجابتك غلط — الصح: ' + esc(rightLetter || '') ) + '</div>';
    } else {
      html += '<div class="verdict">مفيش إجابة رسمية منشورة للسؤال ده</div>';
    }
    if (q.explain) html += '<p dir="auto">' + esc(q.explain) + '</p>';
    if (q.explain_ar) html += '<p class="arline arexplain" dir="auto">' + esc(q.explain_ar) + '</p>';
    html += srcLineHtml(q);
    html += '</div>';
    var next = pos + 1 < a.qs.length ? ('#/s/' + sid + '/l/' + lid + '/q/' + (pos + 1)) : ('#/s/' + sid + '/l/' + lid + '/r');
    html += '<div class="btnrow"><a class="btn" href="' + next + '">' + (pos + 1 < a.qs.length ? 'السؤال اللي بعده' : 'شوف نتيجتك') + '</a></div>';
  }
  html += '</div>';
  view.innerHTML = html;

  Array.prototype.forEach.call(view.querySelectorAll('.opt'), function (btn) {
    btn.addEventListener('click', function () {
      if (hasChosen) return;
      var oi = +btn.getAttribute('data-oi');
      var rr = rec(sub.id, lesson.id);
      if (!rr.attempt) return;
      rr.attempt.picks[qi] = oi;
      rr.answers[qi] = oi;
      noteAnswer(sid, lesson.id, qi, oi, typeof q.answer === 'number' ? q.answer : null);
      saveProgress();
      renderQuestion(sid, lid, pos);
    });
  });
}

function renderResult(sid, lid) {
  var sub = subjectById(sid), lesson = lessonById(sub, lid);
  if (!sub || !lesson) { go('#/'); return; }
  var bank = questionsOf(lesson);
  var a = attemptOf(sub, lesson, false);
  setTop(true, 'النتيجة', lesson.title);
  var total = a ? a.qs.length : 0;
  var answered = 0, right = 0;
  if (a) {
    a.qs.forEach(function (qi) {
      var v = a.picks[qi];
      if (v === undefined || v === null) return;
      answered++;
      if (bank[qi] && typeof bank[qi].answer === 'number' && bank[qi].answer === v) right++;
    });
  }
  var html = '<div class="card"><div class="score"><div class="num">' + ar(right) + ' من ' + ar(total) + '</div>';
  html += '<div class="lbl">' + (answered < total ? 'حلّيت ' + ar(answered) + ' من ' + ar(total) + ' في المحاولة دي' : 'خلصت المحاولة دي') + '</div></div>';
  html += '<ul class="review">';
  if (a) {
    a.qs.forEach(function (qi) {
      var q = bank[qi] || {};
      var v = a.picks[qi];
      var done = v !== undefined && v !== null;
      var ok = done && typeof q.answer === 'number' && q.answer === v;
      var mark = !done ? '<span class="mark none">–</span>' : (ok ? '<span class="mark ok">✓</span>' : '<span class="mark bad">✗</span>');
      var short = String(q.q || '').slice(0, 70);
      html += '<li>' + mark + '<span dir="auto">' + esc(short) + (String(q.q || '').length > 70 ? '…' : '') + '</span></li>';
    });
  }
  html += '</ul>';
  html += '<div class="btnrow"><a class="btn" href="#/s/' + esc(sid) + '/l/' + esc(lid) + '/again">محاولة جديدة بأسئلة تانية</a></div>';
  html += '<div class="btnrow"><a class="btn ghost" href="#/s/' + esc(sid) + '/l/' + esc(lid) + '">رجوع للدرس</a></div>';
  html += '</div>';
  view.innerHTML = html;
}

function attemptView(o) {
  var q = o.q;
  var hasChosen = o.chosen !== undefined && o.chosen !== null;
  var hasKey = typeof q.answer === 'number';
  setTop(true, 'السؤال ' + ar(o.pos + 1) + ' من ' + ar(o.total), o.topSub);
  var html = '<div class="card">';
  var originChip = originChipHtml(q);
  html += '<div class="qhead"><span>' + originChip + qBadges(o.lesson, q) + '</span><span>' + ar(o.pos + 1) + '/' + ar(o.total) + '</span></div>';
  html += '<p class="qtext" dir="auto">' + esc(q.q) + '</p><ul class="opts">';
  o.order.forEach(function (oi, di) {
    var cls = 'opt';
    if (hasChosen) {
      if (hasKey && oi === q.answer) cls += ' correct';
      else if (oi === o.chosen) cls += ' wrong';
      else cls += ' dim';
    }
    html += '<li><button class="' + cls + '" type="button" data-oi="' + oi + '"' + (hasChosen ? ' disabled' : '') + '>' +
            '<span class="letter">' + esc(LETTERS[di] || (di + 1)) + '</span><span dir="auto">' + esc(q.options[oi]) + '</span></button></li>';
  });
  html += '</ul>';
  if (hasChosen) {
    var ok = hasKey && o.chosen === q.answer;
    var rightLetter = hasKey ? LETTERS[o.order.indexOf(q.answer)] : '';
    html += '<div class="feedback ' + (hasKey ? (ok ? 'ok' : 'bad') : '') + '">';
    if (hasKey) {
      html += '<div class="verdict ' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'إجابتك صح' : 'إجابتك غلط — الصح: ' + esc(rightLetter || '')) + '</div>';
    } else {
      html += '<div class="verdict">مفيش إجابة رسمية منشورة للسؤال ده</div>';
    }
    if (q.explain) html += '<p dir="auto">' + esc(q.explain) + '</p>';
    if (q.explain_ar) html += '<p class="arline arexplain" dir="auto">' + esc(q.explain_ar) + '</p>';
    html += srcLineHtml(q);
    html += '</div>';
    html += '<div class="btnrow"><a class="btn" href="' + o.nextHref + '">' + o.nextLabel + '</a></div>';
  }
  html += '</div>';
  view.innerHTML = html;
  Array.prototype.forEach.call(view.querySelectorAll('.opt'), function (btn) {
    btn.addEventListener('click', function () {
      if (hasChosen) return;
      o.onPick(+btn.getAttribute('data-oi'));
    });
  });
}

function cumBase(sid, scopeId) {
  return scopeId === SUBJ_SCOPE ? ('#/s/' + sid + '/c') : ('#/s/' + sid + '/se/' + scopeId + '/c');
}
function cumBack(sid, scopeId) {
  return scopeId === SUBJ_SCOPE ? ('#/s/' + sid) : ('#/s/' + sid + '/se/' + scopeId);
}
function renderCumQuestion(sid, secId, pos) {
  var sub = subjectById(sid), sec = scopeById(sub, secId);
  if (!sub || !sec) { go('#/'); return; }
  var backHref = cumBack(sid, secId);
  var a = scopeAttemptOf(sub, sec, true);
  if (!a) { go(backHref); return; }
  if (pos >= a.items.length) { go(backHref + '/c/r'); return; }
  a.pos = pos;
  saveProgress();
  var it = a.items[pos];
  var lesson = lessonById(sub, it.lid);
  if (!lesson) { go(backHref); return; }
  var q = questionsOf(lesson)[it.qi];
  var key = itemKey(it);
  var base = cumBase(sid, secId);
  var scopeName = secId === SUBJ_SCOPE ? sub.name : (sectionTitle(sec) || sub.name);
  attemptView({
    q: q, pos: pos, total: a.items.length, lesson: lesson,
    banner: 'تدريب تراكمي — أسئلة من كل دروس ' + esc(scopeName),
    topSub: 'تدريب تراكمي · ' + (secId === SUBJ_SCOPE ? sub.name : (sectionTitle(sec) || sub.name)),
    order: (a.orders && a.orders[pos]) || q.options.map(function (_, i) { return i; }),
    chosen: a.picks[key],
    nextHref: pos + 1 < a.items.length ? base + '/q/' + (pos + 1) : base + '/r',
    nextLabel: pos + 1 < a.items.length ? 'السؤال اللي بعده' : 'شوف نتيجتك',
    onPick: function (oi) {
      var recS = sectionRec(sub.id, sec.id);
      if (!recS.attempt) return;
      recS.attempt.picks[key] = oi;
      var lr = rec(sub.id, it.lid);
      lr.answers[it.qi] = oi;
      noteAnswer(sub.id, it.lid, it.qi, oi, typeof q.answer === 'number' ? q.answer : null);
      saveProgress();
      renderCumQuestion(sid, secId, pos);
    }
  });
}

function renderCumResult(sid, secId) {
  var sub = subjectById(sid), sec = scopeById(sub, secId);
  if (!sub || !sec) { go('#/'); return; }
  var a = scopeAttemptOf(sub, sec, false);
  var scopeName = secId === SUBJ_SCOPE ? sub.name : (sectionTitle(sec) || sub.name);
  setTop(true, 'نتيجة التدريب التراكمي', scopeName);
  var total = a ? a.items.length : 0;
  var answered = 0, right = 0;
  if (a) {
    a.items.forEach(function (it) {
      var l = lessonById(sub, it.lid);
      var q = l ? questionsOf(l)[it.qi] : null;
      var v = a.picks[itemKey(it)];
      if (v === undefined || v === null) return;
      answered++;
      if (q && typeof q.answer === 'number' && q.answer === v) right++;
    });
  }
  var html = '<div class="card"><p class="banner" dir="auto">تدريب تراكمي — أسئلة من كل دروس ' + esc(scopeName) + '</p>';
  html += '<div class="score"><div class="num">' + ar(right) + ' من ' + ar(total) + '</div>';
  html += '<div class="lbl">' + (answered < total ? 'حلّيت ' + ar(answered) + ' من ' + ar(total) + ' في المحاولة دي' : 'خلصت المحاولة دي') + '</div></div>';
  html += '<ul class="review">';
  if (a) {
    a.items.forEach(function (it) {
      var l = lessonById(sub, it.lid);
      var q = (l ? questionsOf(l)[it.qi] : null) || {};
      var v = a.picks[itemKey(it)];
      var done = v !== undefined && v !== null;
      var ok = done && typeof q.answer === 'number' && q.answer === v;
      var mark = !done ? '<span class="mark none">–</span>' : (ok ? '<span class="mark ok">✓</span>' : '<span class="mark bad">✗</span>');
      var short = String(q.q || '').slice(0, 70);
      html += '<li>' + mark + '<span dir="auto">' + esc(short) + (String(q.q || '').length > 70 ? '…' : '') + '</span></li>';
    });
  }
  html += '</ul>';
  html += '<div class="btnrow"><a class="btn" href="' + cumBase(sid, secId) + '/again">محاولة جديدة بأسئلة تانية</a></div>';
  html += '<div class="btnrow"><a class="btn ghost" href="' + cumBack(sid, secId) + '">' + (secId === SUBJ_SCOPE ? 'رجوع للمادة' : 'رجوع للقسم') + '</a></div>';
  html += '</div>';
  view.innerHTML = html;
}

/* ---------- تصنيف السنة الدراسية (النحو والبلاغة تراكمي) ---------- */
var YEARS = [{ n: 1, t: 'أولى ثانوي' }, { n: 2, t: 'تانية بكالوريا' }, { n: 3, t: 'تالتة ثانوي' }];
var YEAR_SECTIONS = { nahw: 1, balagha: 1 };
function yearOf(o) {
  if (!o) return 2;
  var y = o.year;
  if (y === undefined || y === null || y === '') return 2;
  if (y === 'تأسيس' || y === '0' || y === 0) return -1;
  return +y;
}
function yearFilter() { return PROGRESS.yearFilter ? +PROGRESS.yearFilter : 0; }
function setYearFilter(n) { PROGRESS.yearFilter = n ? +n : 0; saveProgress(); }
function inYear(o) { var f = yearFilter(); return !f || yearOf(o) === f; }
function yearName(n) {
  if (+n === -1) return 'تأسيس';
  var y = YEARS.filter(function (x) { return x.n === +n; });
  return y.length ? y[0].t : '';
}
function yearLabel(n) { return +n === -1 ? 'التأسيس' : yearName(n); }
function yearListAr(ys) { return (ys || []).map(yearLabel).join(' و'); }
function yearScopeNote(sec) {
  var ys = yearsOfLessons(sec && sec.lessons);
  if (!ys.length) return 'القسم ده تراكمي. اختار السنة اللي عايز تراجعها.';
  return 'القسم ده تراكمي — فيه دروس من ' + yearListAr(ys) + '. اختار السنة اللي عايز تراجعها.';
}
function yearScopedSection(sec) { return !!(sec && YEAR_SECTIONS[sec.id]); }
function yearsOfLessons(lessons) {
  var out = [];
  (lessons || []).forEach(function (l) {
    var y = yearOf(l);
    if (out.indexOf(y) < 0) out.push(y);
  });
  out.sort(function (a, b) { return a - b; });
  return out;
}
function yearChipsHtml(base, extra, years) {
  var f = yearFilter();
  var ys = (years && years.length) ? years : YEARS.map(function (y) { return y.n; });
  var html = '<div class="filters years">';
  html += '<a class="chip' + (!f ? ' on' : '') + '" href="' + base + '/y/0' + (extra || '') + '">كل السنين</a>';
  ys.forEach(function (n) {
    html += '<a class="chip' + (f === n ? ' on' : '') + '" href="' + base + '/y/' + n + (extra || '') + '">' + esc(yearName(n)) + '</a>';
  });
  html += '</div>';
  return html;
}

/* ---------- اختيار دروس التدريب التراكمي ---------- */
var SUBJ_SCOPE = '__all';
function subjectScope(sub) {
  return { id: SUBJ_SCOPE, title: (sub && sub.name) || '', lessons: allLessons(sub), isSubject: true };
}
function scopeById(sub, scopeId) {
  if (!sub) return null;
  if (scopeId === SUBJ_SCOPE) return subjectScope(sub);
  return sectionById(sub, scopeId);
}
function scopeLessons(sub, scope) {
  var ls = ((scope && scope.lessons) || []).filter(function (l) { return inTerm(sub, l); });
  var f = yearFilter();
  if (f) ls = ls.filter(function (l) {
    var s = sectionOfLesson(sub, l.id);
    return yearScopedSection(s) ? inYear(l) : true;
  });
  return ls;
}
function pickKey(sid, secId) { return sid + '/' + secId; }
function pickStore() {
  if (!PROGRESS.secPick || typeof PROGRESS.secPick !== 'object') PROGRESS.secPick = {};
  return PROGRESS.secPick;
}
function pickedIds(sid, secId) {
  var v = pickStore()[pickKey(sid, secId)];
  return Array.isArray(v) ? v : null;
}
function setPicked(sid, secId, ids) {
  var subP = subjectById(sid);
  var all = scopeLessons(subP, scopeById(subP, secId));
  if (ids.length >= all.length) delete pickStore()[pickKey(sid, secId)];
  else pickStore()[pickKey(sid, secId)] = ids.slice();
  saveProgress();
}
function sectionLessonsForYear(sub, sec) { return scopeLessons(sub, sec); }
function pickedLessons(sub, scope) {
  var base = scopeLessons(sub, scope);
  var sel = pickedIds(sub.id, scope.id);
  if (!sel) return base;
  return base.filter(function (l) { return sel.indexOf(l.id) >= 0; });
}
function renderSecPicker(sid, secId) {
  var sub = subjectById(sid), sec = scopeById(sub, secId);
  if (!sub || !sec) { go('#/'); return; }
  var isSubject = secId === SUBJ_SCOPE;
  var backHref = isSubject ? ('#/s/' + esc(sid)) : ('#/s/' + esc(sid) + '/se/' + esc(secId));
  var base = scopeLessons(sub, sec);
  var sel = pickedIds(sid, secId);
  var chosen = sel ? base.filter(function (l) { return sel.indexOf(l.id) >= 0; }) : base;
  setTop(true, 'اختار دروس ' + (isSubject ? sub.name : (sectionTitle(sec) || '')), 'التدريب التراكمي');
  var html = '<div class="card"><p class="note">علّم الدروس اللي عايز تدخل في التدريب التراكمي. الافتراضي كل دروس ' + (isSubject ? 'المادة' : 'القسم') + '، والاختيار بيتحفظ لوحده.</p>';
  html += '<div class="btnrow"><button class="btn ghost" type="button" id="pickAll">تحديد الكل</button></div>';
  html += '<div class="btnrow"><button class="btn ghost" type="button" id="pickNone">إلغاء الكل</button></div></div>';
  html += '<div class="card"><ul class="picklist">';
  base.forEach(function (l, i) {
    var on = chosen.some(function (x) { return x.id === l.id; });
    html += '<li><label class="pickrow"><input type="checkbox" data-lid="' + esc(l.id) + '"' + (on ? ' checked' : '') + '>' +
      '<span class="pickname" dir="auto">' + esc(l.title) + '</span>' +
      '<span class="pickn">' + questionsOf(l).length + ' سؤال</span></label></li>';
  });
  html += '</ul>';
  var nq = chosen.reduce(function (a, l) { return a + questionsOf(l).length; }, 0);
  html += '<p class="meta">' + metaLine([nq + ' سؤال من ' + pickedWord(chosen.length)]) + '</p>';
  html += '<div class="btnrow"><a class="btn" href="' + backHref + '">' + (isSubject ? 'رجوع للمادة' : 'رجوع للقسم') + '</a></div></div>';
  view.innerHTML = html;
  function currentIds() {
    return Array.prototype.map.call(view.querySelectorAll('input[data-lid]'), function (c) {
      return { id: c.getAttribute('data-lid'), on: c.checked };
    }).filter(function (x) { return x.on; }).map(function (x) { return x.id; });
  }
  function commit() {
    setPicked(sid, secId, currentIds());
    renderSecPicker(sid, secId);
  }
  Array.prototype.forEach.call(view.querySelectorAll('input[data-lid]'), function (c) {
    c.addEventListener('change', commit);
  });
  var all = document.getElementById('pickAll');
  if (all) all.addEventListener('click', function () {
    Array.prototype.forEach.call(view.querySelectorAll('input[data-lid]'), function (c) { c.checked = true; });
    commit();
  });
  var none = document.getElementById('pickNone');
  if (none) none.addEventListener('click', function () {
    Array.prototype.forEach.call(view.querySelectorAll('input[data-lid]'), function (c) { c.checked = false; });
    commit();
  });
}

/* ---------- mistakes box ---------- */
function mistakesStore() {
  if (!PROGRESS.mistakes || typeof PROGRESS.mistakes !== 'object') PROGRESS.mistakes = {};
  return PROGRESS.mistakes;
}
function mk(sid, lid, qi) {
  var sub = subjectById(sid);
  var pre = (sub && (lidShared(sub, lid) || secShared(sectionOfLesson(sub, lid)))) ? sid : sid + termSuffix();
  return pre + '|' + lid + '|' + qi;
}
function addMistake(sid, lid, qi) { mistakesStore()[mk(sid, lid, qi)] = Date.now(); }
function removeMistake(sid, lid, qi) { delete mistakesStore()[mk(sid, lid, qi)]; }
function noteAnswer(sid, lid, qi, chosen, answer) {
  if (answer === null || answer === undefined) return;
  if (chosen !== answer) addMistake(sid, lid, qi);
}
function mistakeList(sidFilter) {
  var st = mistakesStore(), out = [];
  Object.keys(st).forEach(function (k) {
    var p = k.split('|');
    var sidRaw = p[0], lid = p[1], qi = +p[2];
    var keyTerm = 1, at = sidRaw.indexOf('@t');
    var sid = sidRaw;
    if (at >= 0) { sid = sidRaw.slice(0, at); keyTerm = +sidRaw.slice(at + 2) || 1; }
    if (sidFilter && sid !== sidFilter) return;
    var sub = subjectById(sid);
    if (!sub) return;
    if (keyTerm !== curTerm() && !lidShared(sub, lid)) return;
    var l = lessonById(sub, lid);
    if (!l) return;
    var secOfIt = sectionOfLesson(sub, lid);
    if (secOfIt && yearScopedSection(secOfIt) && !inYear(l)) return;
    var q = questionsOf(l)[qi];
    if (!q) return;
    out.push({ sid: sid, lid: lid, qi: qi, q: q, lesson: l, sub: sub, at: st[k] });
  });
  out.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
  return out;
}
function boxRec() {
  if (!PROGRESS.box || typeof PROGRESS.box !== 'object') PROGRESS.box = {};
  return PROGRESS.box;
}
function startBoxAttempt() {
  var items = shuffle(mistakeList()).slice(0, 20);
  if (!items.length) return null;
  boxRec().attempt = {
    items: items.map(function (it) { return { sid: it.sid, lid: it.lid, qi: it.qi }; }),
    orders: items.map(function (it) {
      return shuffle(it.q.options.map(function (_, oi) { return oi; }));
    }),
    picks: {}
  };
  saveProgress();
  return boxRec().attempt;
}
function boxAttempt() { return (PROGRESS.box && PROGRESS.box.attempt) || null; }

function renderMistakes(sidFilter) {
  var all = mistakeList();
  var list = sidFilter ? all.filter(function (x) { return x.sid === sidFilter; }) : all;
  setTop(true, 'صندوق الأخطاء', 'الأسئلة اللي غلطت فيها');
  var html = '';
  if (!all.length) {
    html += '<div class="card"><div class="empty"><div class="big">الصندوق فاضي</div>' +
      'كل سؤال بتغلط فيه بيتحط هنا لوحده، وتقدر تراجعه بعدين. لسه ما غلطت في حاجة.</div></div>';
    view.innerHTML = html;
    return;
  }
  var subs = [];
  all.forEach(function (x) { if (subs.indexOf(x.sid) < 0) subs.push(x.sid); });
  html += '<div class="card"><div class="qhead"><span class="chip gold">' + qWord(all.length) + ' في الصندوق</span></div>';
  html += '<p class="note">الأسئلة بتخرج من الصندوق لما تحلها صح هنا. الغلط فيها تاني مش بيزوّد حاجة.</p>';
  var boxScoped = list.some(function (x) {
    var secOf = sectionOfLesson(x.sub, x.lid);
    return secOf && yearScopedSection(secOf);
  });
  if (boxScoped) {
    var boxYears = yearsOfLessons(list.map(function (x) { return lessonById(x.sub, x.lid); }).filter(Boolean));
    html += yearChipsHtml('#/mistakes' + (sidFilter ? '/f/' + esc(sidFilter) : ''), '', boxYears);
  }
  html += '<div class="filters">';
  html += '<a class="chip' + (!sidFilter ? ' on' : '') + '" href="#/mistakes">الكل</a>';
  subs.forEach(function (sid) {
    var sub = subjectById(sid);
    if (!sub) return;
    var n = all.filter(function (x) { return x.sid === sid; }).length;
    html += '<a class="chip' + (sidFilter === sid ? ' on' : '') + '" href="#/mistakes/f/' + esc(sid) + '">' + esc(sub.name) + ' <span class="cnt">' + qWord(n) + '</span></a>';
  });
  html += '</div>';
  if (list.length) {
    html += '<div class="btnrow"><a class="btn" href="#/mistakes/again">ابدأ تدريب على ' + (list.length === all.length ? 'كل اللي في الصندوق' : 'الأسئلة دي') + '</a></div>';
  } else {
    html += '<p class="note">مفيش أسئلة في الفلتر ده.</p>';
  }
  html += '</div>';
  html += '<ul class="review">';
  list.slice(0, 40).forEach(function (x) {
    var short = String(x.q.q || '').slice(0, 80);
    html += '<li><span class="mark bad">✗</span><span dir="auto">' + esc(short) + (String(x.q.q || '').length > 80 ? '…' : '') +
      '</span><span class="src">' + esc(x.sub.name) + ' — ' + esc(x.lesson.title) + '</span></li>';
  });
  html += '</ul>';
  view.innerHTML = html;
}

function renderBoxQuestion(pos) {
  var a = boxAttempt();
  if (!a || !a.items || !a.items.length) { go('#/mistakes'); return; }
  if (pos >= a.items.length) { go('#/mistakes/r'); return; }
  var it = a.items[pos];
  var sub = subjectById(it.sid), l = sub ? lessonById(sub, it.lid) : null;
  var q = l ? questionsOf(l)[it.qi] : null;
  if (!q) { go('#/mistakes'); return; }
  var key = pos;
  attemptView({
    q: q, pos: pos, total: a.items.length, lesson: l,
    banner: 'صندوق الأخطاء — ' + esc(l.title),
    topSub: 'صندوق الأخطاء',
    order: (a.orders && a.orders[pos]) || q.options.map(function (_, i) { return i; }),
    chosen: a.picks[key],
    nextHref: pos + 1 < a.items.length ? '#/mistakes/q/' + (pos + 1) : '#/mistakes/r',
    nextLabel: pos + 1 < a.items.length ? 'السؤال اللي بعده' : 'شوف نتيجة المراجعة',
    onPick: function (oi) {
      var aa = boxAttempt();
      if (!aa) return;
      aa.picks[key] = oi;
      var right = typeof q.answer === 'number';
      if (right && oi === q.answer) removeMistake(it.sid, it.lid, it.qi);
      var lr = rec(it.sid, it.lid);
      lr.answers[it.qi] = oi;
      saveProgress();
      renderBoxQuestion(pos);
    }
  });
}

function renderBoxResult() {
  var a = boxAttempt();
  setTop(true, 'نتيجة المراجعة', 'صندوق الأخطاء');
  var total = a ? a.items.length : 0;
  var right = 0, wrong = 0;
  if (a) {
    a.items.forEach(function (it, pos) {
      var sub = subjectById(it.sid), l = sub ? lessonById(sub, it.lid) : null;
      var q = l ? questionsOf(l)[it.qi] : null;
      var v = a.picks[pos];
      if (v === undefined || v === null) return;
      if (q && typeof q.answer === 'number' && v === q.answer) right++; else wrong++;
    });
  }
  var html = '<div class="card"><div class="score"><div class="num">' + ar(right) + ' من ' + ar(total) + '</div>';
  html += '<div class="lbl">' + ar(right) + ' طلعوا من الصندوق، ' + ar(wrong) + ' لسه فيه</div></div>';
  html += '<p class="note">اللي جاوبته صح هنا خرج من الصندوق خلاص. اللي غلطت فيه فضل مكانه.</p>';
  html += '<div class="btnrow"><a class="btn" href="#/mistakes/again">مراجعة تانية بترتيب جديد</a></div>';
  html += '<div class="btnrow"><a class="btn ghost" href="#/mistakes">رجوع للصندوق</a></div></div>';
  view.innerHTML = html;
}

/* ---------- timed exam ---------- */
var EXAM_N = 20, EXAM_MIN = 30;
var examTimer = null;
function stopExamClock() { if (examTimer) { clearInterval(examTimer); examTimer = null; } }
function examHistory() {
  if (!Array.isArray(PROGRESS.exams)) PROGRESS.exams = [];
  return PROGRESS.exams;
}
function examPool(sid, secId, noFilter) {
  var sub = subjectById(sid);
  if (!sub) return [];
  var tf = noFilter ? '' : typeFilterOf(typeFKey('exam', sid, null));
  var secObj = secId ? (sectionById(sub, secId) || {}) : null;
  var lessons = secId ? (secObj.lessons || []) : allLessons(sub);
  var scoped = secId ? yearScopedSection(secObj) : (sub.id === 'arabic');
  var out = [];
  lessons.forEach(function (l) {
    if (scoped && !inYear(l)) return;
    questionsOf(l).forEach(function (q, qi) {
      if (tf && (q.type || '') !== tf) return;
      out.push({ sid: sid, lid: l.id, qi: qi, q: q, lesson: l });
    });
  });
  if (!secId) {
    virtualGroups(sub).forEach(function (g) {
      if (curTerm() === 2 && !lidShared(sub, g.id)) return;
      var vl = virtualLesson(sub, g.id);
      if (!vl) return;
      vl.questions.forEach(function (q, i) {
        if (tf && (q.type || '') !== tf) return;
        out.push({ sid: sid, lid: vl.id, qi: i, q: q, lesson: vl });
      });
    });
  }
  return out;
}
function startExam(sid, secId) {
  var pool = examPool(sid, secId);
  if (!pool.length) return null;
  var picked = shuffle(pool).slice(0, Math.min(EXAM_N, pool.length));
  PROGRESS.exam = {
    sid: sid, sec: secId || null, term: curTerm(),
    items: picked.map(function (x) { return { sid: x.sid, lid: x.lid, qi: x.qi }; }),
    orders: picked.map(function (x) { return shuffle(x.q.options.map(function (_, oi) { return oi; })); }),
    picks: {},
    startedAt: Date.now(),
    endsAt: Date.now() + EXAM_MIN * 60000,
    dur: EXAM_MIN * 60000
  };
  saveProgress();
  return PROGRESS.exam;
}
function clearExam() { PROGRESS.exam = null; saveProgress(); stopExamClock(); }
function examLeftMs() {
  var e = PROGRESS.exam;
  if (!e || !e.endsAt) return 0;
  return Math.max(0, e.endsAt - Date.now());
}
function fmtClock(ms) {
  var s = Math.max(0, Math.round(ms / 1000));
  var m = Math.floor(s / 60), r = s % 60;
  return ar((m < 10 ? '0' : '') + m) + ':' + ar((r < 10 ? '0' : '') + r);
}
function examScopeLabel(sid, secId) {
  var sub = subjectById(sid);
  if (!sub) return '';
  if (!secId) return sub.name;
  var sec = sectionById(sub, secId);
  return sub.name + ' — ' + (sec ? sectionTitle(sec) : '');
}

function renderExamHome() {
  setTop(true, 'امتحان بالوقت', 'بدون تصحيح لحد ما تسلّم');
  var html = '<div class="card"><p class="note">امتحان من غير تصحيح ولا شرح أثناء الحل. الساعة شغالة، ولما الوقت يخلص بيتسلّم لوحده.</p>';
  html += '<div class="list">';
  (DATA.subjects || []).forEach(function (sub) {
    var n = examPool(sub.id, null).length;
    if (!n) return;
    html += '<a class="card subject" href="#/exam/s/' + esc(sub.id) + '"><div class="body">' +
      '<div class="name" dir="auto">' + esc(sub.name) + '</div>' +
      '<div class="meta">' + metaLine([ar(n) + ' سؤال متاح', 'امتحان ' + ar(Math.min(EXAM_N, n)) + ' سؤال']) + '</div></div></a>';
  });
  html += '</div></div>';
  var hist = examHistory().filter(function (h) { return (h.term || 1) === curTerm(); });
  html += '<h2 class="section">امتحاناتك اللي فاتت</h2>';
  if (!hist.length) {
    html += '<div class="card"><div class="empty"><div class="big">لسه ما عملتش امتحان</div>أول ما تخلّص امتحان، نتيجته هتتحفظ هنا على جهازك.</div></div>';
  } else {
    html += '<ul class="review">';
    hist.slice().reverse().forEach(function (h) {
      var pct = h.total ? Math.round(h.right / h.total * 100) : 0;
      html += '<li><span class="mark ' + (pct >= 50 ? 'ok' : 'bad') + '">' + ar(h.right) + '</span>' +
        '<span dir="auto">' + esc(h.scope) + '</span>' +
        '<span class="src">' + ar(h.right) + ' من ' + ar(h.total) + '، ' + fmtClock(h.seconds * 1000) + ' دقيقة، ' + esc(h.when) + '</span></li>';
    });
    html += '</ul>';
  }
  view.innerHTML = html;
}

function renderExamScopes(sid) {
  var sub = subjectById(sid);
  if (!sub) { go('#/exam'); return; }
  setTop(true, 'امتحان — ' + sub.name, 'اختار المدى');
  var html = '<div class="card"><p class="note">الامتحان ' + ar(EXAM_N) + ' سؤال في ' + ar(EXAM_MIN) + ' دقيقة، عشوائي من البنك كله.</p>';
  var ekey = typeFKey('exam', sid, null);
  var eRaw = examPool(sid, null, true);
  html += typeChipsHtml('#/exam/s/' + esc(sid), ekey, eRaw.map(function (x) { return x.q; }));
  var nAll = examPool(sid, null).length;
  html += '<div class="list">';
  html += '<a class="card" href="#/exam/go/' + esc(sid) + '"><div class="body"><div class="name">المادة كلها</div>' +
    '<div class="meta">' + metaLine([ar(Math.min(EXAM_N, nAll)) + ' سؤال من ' + ar(nAll)]) + '</div></div></a>';
  var anyScoped = sectionsOf(sub).some(function (x) { return yearScopedSection(x); });
  if (anyScoped) {
    var examYears = [];
    sectionsOf(sub).forEach(function (x) {
      if (!yearScopedSection(x)) return;
      yearsOfLessons(x.lessons).forEach(function (y) { if (examYears.indexOf(y) < 0) examYears.push(y); });
    });
    examYears.sort(function (a, b) { return a - b; });
    html += '</div><div class="card">' + yearChipsHtml('#/exam/s/' + esc(sid), '', examYears) +
      '<p class="note">دروس النحو والبلاغة تراكمية، والامتحان بياخد من السنة المختارة. السنين اللي فيها دروس: ' + examYears.map(yearLabel).join(' · ') + '.</p></div><div class="list">';
  }
  sectionsOf(sub).forEach(function (sec) {
    var n = examPool(sid, sec.id).length;
    html += '<a class="card" href="#/exam/go/' + esc(sid) + '/' + esc(sec.id) + '"><div class="body">' +
      '<div class="name" dir="auto">' + esc(sectionTitle(sec)) + '</div>' +
      '<div class="meta">' + metaLine([n ? ar(Math.min(EXAM_N, n)) + ' سؤال من ' + ar(n) : 'مفيش أسئلة بالنوع ده هنا']) + '</div></div></a>';
  });
  html += '</div></div>';
  html += '<div class="btnrow"><a class="btn ghost" href="#/exam">رجوع</a></div>';
  view.innerHTML = html;
}

function renderExamQuestion(pos) {
  var e = PROGRESS.exam;
  if (!e || !e.items || !e.items.length) { go('#/exam'); return; }
  if (pos >= e.items.length) { finishExam(); return; }
  e.pos = pos;
  saveProgress();
  var it = e.items[pos];
  var sub = subjectById(it.sid), l = sub ? lessonById(sub, it.lid) : null;
  var q = l ? questionsOf(l)[it.qi] : null;
  if (!q) { finishExam(); return; }
  var chosen = e.picks[pos];
  var hasChosen = chosen !== undefined && chosen !== null;
  var order = (e.orders && e.orders[pos]) || q.options.map(function (_, i) { return i; });
  setTop(true, 'السؤال ' + ar(pos + 1) + ' من ' + ar(e.items.length), examScopeLabel(e.sid, e.sec));
  var html = '<div class="card">';
  html += '<div class="qhead"><span class="clock" id="clock">' + fmtClock(examLeftMs()) + '</span>' +
    (qTypeLabel(q) ? '<span>' + qTypeBadge(q) + '</span>' : '') +
    '<span>' + ar(pos + 1) + '/' + ar(e.items.length) + '</span></div>';
  html += '<p class="qtext" dir="auto">' + esc(q.q) + '</p><ul class="opts">';
  order.forEach(function (oi, di) {
    var cls = 'opt' + (hasChosen && oi === chosen ? ' picked' : '');
    html += '<li><button class="' + cls + '" type="button" data-oi="' + oi + '">' +
      '<span class="letter">' + esc(LETTERS[di] || (di + 1)) + '</span><span dir="auto">' + esc(q.options[oi]) + '</span></button></li>';
  });
  html += '</ul>';
  html += '<p class="note">' + (hasChosen ? 'إجابتك اتسجلت. لو مشيت للسؤال اللي بعده مش هتقدر تغيّرها.' : 'اختار إجابة، وبعد كده امشي للسؤال اللي بعده.') + '</p>';
  html += '<div class="btnrow"><button class="btn" type="button" id="examNext"' + (hasChosen ? '' : ' disabled') + '>' +
    (pos + 1 < e.items.length ? 'السؤال اللي بعده' : 'سلّم الامتحان') + '</button></div>';
  html += '<div class="btnrow"><a class="btn ghost" href="#/exam/leave" id="examQuit">انسحاب من الامتحان</a></div>';
  html += '</div>';
  view.innerHTML = html;

  Array.prototype.forEach.call(view.querySelectorAll('.opt'), function (btn) {
    btn.addEventListener('click', function () {
      if (hasChosen) return;
      var ee = PROGRESS.exam;
      if (!ee) return;
      ee.picks[pos] = +btn.getAttribute('data-oi');
      saveProgress();
      renderExamQuestion(pos);
    });
  });
  var nb = document.getElementById('examNext');
  if (nb) nb.addEventListener('click', function () {
    if (pos + 1 < e.items.length) go('#/exam/run/q/' + (pos + 1)); else finishExam();
  });
  var qb = document.getElementById('examQuit');
  if (qb) qb.addEventListener('click', function (ev) {
    ev.preventDefault();
    if (window.confirm('تسيب الامتحان ده؟ مش هيتحسب في سجلك.')) { clearExam(); go('#/exam'); }
  });
  stopExamClock();
  examTimer = setInterval(function () {
    var el = document.getElementById('clock');
    var left = examLeftMs();
    if (el) el.textContent = fmtClock(left);
    if (left <= 0) { stopExamClock(); finishExam(); }
  }, 1000);
}

function finishExam() {
  stopExamClock();
  var e = PROGRESS.exam;
  if (!e) { go('#/exam'); return; }
  var right = 0, total = e.items.length;
  e.items.forEach(function (it, pos) {
    var sub = subjectById(it.sid), l = sub ? lessonById(sub, it.lid) : null;
    var q = l ? questionsOf(l)[it.qi] : null;
    var v = e.picks[pos];
    var ok = q && typeof q.answer === 'number' && v === q.answer;
    if (ok) right++;
    if (v !== undefined && v !== null) {
      var lr = rec(it.sid, it.lid);
      lr.answers[it.qi] = v;
      if (q) noteAnswer(it.sid, it.lid, it.qi, v, typeof q.answer === 'number' ? q.answer : null);
    }
  });
  var used = Math.min(e.dur, Date.now() - e.startedAt);
  e.finished = true;
  e.right = right;
  e.seconds = Math.round(used / 1000);
  PROGRESS.lastExam = { items: e.items, picks: e.picks, orders: e.orders, sid: e.sid, sec: e.sec, right: right, total: total, seconds: e.seconds };
  var hist = examHistory();
  var d = new Date();
  hist.push({
    scope: examScopeLabel(e.sid, e.sec), right: right, total: total, term: curTerm(),
    seconds: Math.round(used / 1000), when: ar(d.getDate()) + '/' + ar(d.getMonth() + 1)
  });
  if (hist.length > 30) hist.splice(0, hist.length - 30);
  saveProgress();
  go('#/exam/run/r');
}

function renderExamResult() {
  var last = PROGRESS.lastExam;
  setTop(true, 'نتيجة الامتحان', last ? examScopeLabel(last.sid, last.sec) : '');
  if (!last) { go('#/exam'); return; }
  var pct = last.total ? Math.round(last.right / last.total * 100) : 0;
  var html = '<div class="card"><div class="score"><div class="num">' + ar(last.right) + ' من ' + ar(last.total) + '</div>';
  html += '<div class="lbl">النتيجة — عدد الأسئلة اللي جاوبتها صح من إجمالي أسئلة الامتحان</div></div>';
  html += '<ul class="facts">';
  html += '<li><span class="k">النسبة المئوية</span><span class="v">' + ar(pct) + '٪</span></li>';
  html += '<li><span class="k">الوقت اللي خدته</span><span class="v">' + fmtClock(last.seconds * 1000) + ' من ' + ar(EXAM_MIN) + ' دقيقة</span></li>';
  html += '</ul>';
  html += '<p class="note">تحت كل سؤال: إجابتك، والإجابة الصح، والشرح لو موجود.</p></div>';
  last.items.forEach(function (it, pos) {
    var sub = subjectById(it.sid), l = sub ? lessonById(sub, it.lid) : null;
    var q = l ? questionsOf(l)[it.qi] : null;
    if (!q) return;
    var v = last.picks[pos];
    var hasKey = typeof q.answer === 'number';
    var ok = hasKey && v === q.answer;
    var order = (last.orders && last.orders[pos]) || q.options.map(function (_, i) { return i; });
    html += '<div class="card"><div class="qhead"><span class="chip ' + (ok ? 'gold' : '') + '">' +
      (v === undefined || v === null ? 'ماسبتش إجابة' : (ok ? 'صح' : 'غلط')) + '</span><span>' + ar(pos + 1) + '/' + ar(last.items.length) + '</span></div>';
    html += '<p class="qtext" dir="auto">' + esc(q.q) + '</p>';
    html += '<div class="feedback ' + (ok ? 'ok' : 'bad') + '">';
    if (v !== undefined && v !== null) html += '<div class="verdict">إجابتك: <span dir="auto">' + esc(q.options[v]) + '</span></div>';
    if (hasKey) html += '<div class="verdict ' + (ok ? 'ok' : 'bad') + '">الصح: <span dir="auto">' + esc(q.options[q.answer]) + '</span></div>';
    if (q.explain) html += '<p dir="auto">' + esc(q.explain) + '</p>';
    if (q.explain_ar) html += '<p class="arline arexplain" dir="auto">' + esc(q.explain_ar) + '</p>';
    html += srcLineHtml(q);
    html += '</div></div>';
  });
  html += '<div class="btnrow"><a class="btn" href="#/exam/s/' + esc(last.sid) + '">امتحان تاني</a></div>';
  html += '<div class="btnrow"><a class="btn ghost" href="#/exam">رجوع للامتحانات</a></div>';
  view.innerHTML = html;
  clearExam();
}

/* ---------- study plan ---------- */
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function isoOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function todayMid() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
function planGet() {
  var p = PROGRESS.plan;
  if (!p || typeof p !== 'object') return null;
  if (p.date && !p.byTerm) return curTerm() === 1 ? p : null;
  var x = p.byTerm && p.byTerm[curTerm()];
  return (x && x.date) ? x : null;
}
function planSet(dateISO) {
  if (!dateISO) return;
  var p = PROGRESS.plan;
  if (!p || typeof p !== 'object' || (p.date && !p.byTerm)) {
    p = { byTerm: (p && p.date) ? { 1: { date: p.date, setAt: p.setAt } } : {} };
  }
  if (!p.byTerm) p.byTerm = {};
  p.byTerm[curTerm()] = { date: dateISO, setAt: Date.now() };
  PROGRESS.plan = p;
  saveProgress();
}
function planClear() {
  var p = PROGRESS.plan;
  if (p && p.byTerm) {
    delete p.byTerm[curTerm()];
    if (!Object.keys(p.byTerm).length) PROGRESS.plan = null;
  } else {
    PROGRESS.plan = null;
  }
  saveProgress();
}
function planLessons() {
  var out = [];
  (DATA.subjects || []).forEach(function (sub) {
    lessonsOfTerm(sub, curTerm()).filter(function (l) { return !(curTerm() === 2 && lessonShared(sub, l)); }).forEach(function (l) {
      var bank = questionsOf(l).length;
      if (!bank) return;
      var r = PROGRESS[recKey(sub.id, l.id)];
      var done = r && r.answers ? answeredKeys(r).length : 0;
      out.push({ sub: sub, lesson: l, bank: bank, done: Math.min(done, bank), finished: done >= bank });
    });
  });
  return out;
}
function planState() {
  var p = planGet();
  var all = planLessons();
  var remaining = all.filter(function (x) { return !x.finished; });
  var st = { set: !!p, all: all, remaining: remaining, daysLeft: null, totalDays: null, perDay: 0, today: [], behind: 0 };
  if (!p) return st;
  var target = new Date(p.date + 'T00:00:00');
  var ms = target - todayMid();
  st.daysLeft = Math.round(ms / 86400000);
  st.overdue = st.daysLeft < 0;
  st.totalDays = Math.max(1, Math.ceil((target - new Date(p.setAt || Date.now())) / 86400000));
  var days = Math.max(1, st.daysLeft + (st.overdue ? 0 : 1));
  st.days = days;
  st.perDay = remaining.length ? Math.ceil(remaining.length / days) : 0;
  st.today = remaining.slice(0, st.perDay);
  var elapsed = Math.max(0, st.totalDays - days);
  var expectedDone = Math.min(all.length, Math.round(all.length * elapsed / st.totalDays));
  var doneCount = all.length - remaining.length;
  st.doneCount = doneCount;
  st.behind = Math.max(0, expectedDone - doneCount);
  return st;
}
function qWord(n) {
  if (n === 1) return 'سؤال واحد';
  if (n === 2) return 'سؤالين';
  if (n >= 3 && n <= 10) return ar(n) + ' أسئلة';
  return ar(n) + ' سؤال';
}
function daysWord(n) {
  if (n < 0) return 'الموعد فات';
  if (n === 0) return 'النهارده آخر يوم';
  if (n === 1) return 'باقي يوم واحد';
  if (n === 2) return 'باقي يومين';
  if (n <= 10) return 'باقي ' + ar(n) + ' أيام';
  return 'باقي ' + ar(n) + ' يوم';
}
function doneWord(n, total) {
  if (!n) return 'لسه ما خلصتش حاجة من ' + ar(total);
  return 'خلصت ' + ar(n) + ' من ' + ar(total);
}
function renderPlan() {
  setTop(true, 'خطة المذاكرة', termName() + ' — اختيارية، تقدر تمسحها في أي وقت');
  var st = planState();
  var html = '';
  if (!st.set) {
    html += '<div class="card"><p class="note">حدد تاريخ امتحانك، والتطبيق هيوزّع الدروس اللي لسه ما خلصتهاش على الأيام الباقية. لو مش عايز، مفيش حاجة هتفضل تفكّرك.</p>';
    if (!planLessons().length) {
      html += '<p class="note" style="font-size:13px">مفيش دروس في ' + esc(termName()) + ' لسه، فمفيش حاجة تتوزع. الخطة هتشتغل أول ما المحتوى يوصل.</p>';
      html += '<div class="btnrow"><a class="btn ghost" href="#/">رجوع</a></div></div>';
      view.innerHTML = html;
      return;
    }
    html += '<label class="note" for="planDate">تاريخ الامتحان</label>';
    html += '<input id="planDate" type="date" dir="ltr" style="font:inherit;padding:10px;border-radius:10px;border:1px solid #ddd;width:100%;margin:6px 0 10px">';
    html += '<div class="btnrow"><button class="btn" type="button" id="planSave">احسب الخطة</button></div>';
    html += '<div class="btnrow"><a class="btn ghost" href="#/">رجوع</a></div></div>';
    view.innerHTML = html;
    var sv = document.getElementById('planSave');
    if (sv) sv.addEventListener('click', function () {
      var v = document.getElementById('planDate').value;
      if (!v) return;
      planSet(v);
      renderPlan();
    });
    return;
  }
  var p = planGet();
  var d = new Date(p.date + 'T00:00:00');
  html += '<div class="card"><div class="qhead"><span class="chip gold">الامتحان ' + ar(d.getDate()) + '/' + ar(d.getMonth() + 1) + '</span></div>';
  var bits = [];
  bits.push(daysWord(st.daysLeft));
  bits.push(st.remaining.length === 1 ? 'باقي درس واحد' : 'باقي ' + ar(st.remaining.length) + ' درس');
  bits.push(doneWord(st.doneCount, st.all.length));
  html += '<div class="meta wrap">' + metaLine(bits) + '</div>';
  html += '<p class="note">' + (st.behind > 0
    ? 'متأخر بحوالي ' + ar(st.behind) + ' درس عن الخطة. الباقي اتوزّع من جديد على الأيام اللي فاضلة.'
    : 'ماشي في الخطة.') + '</p></div>';

  if (!st.remaining.length) {
    html += '<div class="card"><div class="empty"><div class="big">خلصت كل الدروس</div>مفيش حاجة فاضلة قبل الامتحان. راجع من صندوق الأخطاء أو اعمل امتحان بالوقت.</div></div>';
  } else {
    var t = st.today[0];
    html += '<div class="card"><h2 class="section" style="margin-top:0">النهارده</h2>';
    html += '<p class="qtext" dir="auto">النهارده: ' + esc(t.sub.name) + ' — ' + esc(t.lesson.title) + '</p>';
    if (st.today.length > 1) {
      html += '<p class="note">وكمان النهارده (' + ar(st.today.length - 1) + '):</p><ul class="review">';
      st.today.slice(1).forEach(function (x) {
        html += '<li><span dir="auto">' + esc(x.sub.name) + ' — ' + esc(x.lesson.title) + '</span></li>';
      });
      html += '</ul>';
    }
    html += '<div class="btnrow"><a class="btn" href="#/s/' + esc(t.sub.id) + '/l/' + esc(t.lesson.id) + '">افتح الدرس</a></div>';
    html += '<p class="note">فاضل ' + ar(st.remaining.length) + ' درس على الامتحان.</p></div>';

    html += '<div class="card"><h2 class="section" style="margin-top:0">بعد كده</h2><ul class="review">';
    var upto = Math.min(st.remaining.length, st.perDay * 4);
    st.remaining.slice(st.perDay, upto).forEach(function (x) {
      html += '<li><span dir="auto">' + esc(x.sub.name) + ' — ' + esc(x.lesson.title) + '</span></li>';
    });
    if (st.remaining.length > upto) html += '<li><span class="src">وبعدهم ' + ar(st.remaining.length - upto) + ' درس كمان</span></li>';
    html += '</ul></div>';
  }
  html += '<div class="card"><div class="btnrow"><button class="btn ghost" type="button" id="planReset">غيّر التاريخ أو امسح الخطة</button></div></div>';
  view.innerHTML = html;
  var rs = document.getElementById('planReset');
  if (rs) rs.addEventListener('click', function () { planClear(); renderPlan(); });
}

/* ---------- أهم الأفكار ---------- */
function ideasOf(sub) { return (sub && sub.ideas) || []; }
function allIdeas() {
  var out = [];
  (DATA.subjects || []).forEach(function (sub) {
    ideasOf(sub).forEach(function (r) { if (inIdeaTerm(sub, r)) out.push({ sub: sub, rule: r }); });
  });
  return out;
}
function showAr() { return PROGRESS.showAr === false ? false : true; }
function setShowAr(v) { PROGRESS.showAr = !!v; saveProgress(); }
function applyArPref() {
  if (document.body) document.body.classList.toggle('hide-ar', !showAr());
}
function ideasYear() { return PROGRESS.ideasYear ? +PROGRESS.ideasYear : 0; }
function setIdeasYear(n) { PROGRESS.ideasYear = n ? +n : 0; saveProgress(); }
function ideaSkills(sub) {
  var out = [];
  ideasOf(sub).forEach(function (r) {
    if (!inIdeaTerm(sub, r)) return;
    if (r.skill && out.indexOf(r.skill) < 0) out.push(r.skill);
  });
  return out;
}
function ideaYears(sub) {
  var out = [];
  ideasOf(sub).forEach(function (r) {
    if (!inIdeaTerm(sub, r)) return;
    if (r.year === undefined || r.year === null || r.year === '') return;
    var y = yearOf(r);
    if (out.indexOf(y) < 0) out.push(y);
  });
  out.sort(function (a, b) { return a - b; });
  return out;
}
function skillLabel(s) {
  var m = {
    grammar: 'القواعد (Grammar)', writing: 'الكتابة (Writing)', reading: 'القراءة (Reading)',
    criticism: 'النقد (Criticism)', essay: 'المقال (Essay)', vocabulary: 'المفردات (Vocabulary)'
  };
  return m[s] || s;
}
function ruleCard(sub, r, showSub) {
  var html = '<article class="rule" data-id="' + esc(r.id) + '">';
  html += '<button class="rulehead" type="button" aria-expanded="false">';
  html += '<span class="rtitle" dir="auto">' + esc(r.title) + '</span>';
  html += '<span class="chev" aria-hidden="true">+</span></button>';
  if (r.title_ar) html += '<div class="arline artitle" dir="auto">' + esc(r.title_ar) + '</div>';
  if (showSub) html += '<div class="rsub">' + esc(sub.name) + (r.sec ? ' — ' + esc(r.sec) : '') + '</div>';
  var yl = (r.year !== undefined && r.year !== null && r.year !== '') ? yearName(yearOf(r)) : '';
  if (yl) html += '<div class="rsub">' + esc(yl) + '</div>';
  if (r.body) html += '<p class="rbody clamp" dir="auto">' + esc(r.body) + '</p>';
  if (r.body_ar) html += '<p class="rbody arline arbody" dir="auto">' + esc(r.body_ar) + '</p>';
  if (r.source) html += '<p class="rsrc" hidden dir="auto">المصدر: ' + esc(r.source) + '</p>';
  if (r.points && r.points.length) {
    html += '<ul class="rpoints" hidden>';
    r.points.forEach(function (p) { html += '<li dir="auto">' + esc(p) + '</li>'; });
    html += '</ul>';
  } else if (!r.body) {
    html += '<p class="note">لسه مفيش تفاصيل للقاعدة دي في المحتوى.</p>';
  }
  var gqN = sub ? grammarQsOfRule(sub, r.id).length : 0;
  if (gqN) {
    html += '<div class="gqrow"><span class="chip">' + ar(gqN) + ' سؤال على القاعدة</span>' +
      '<a class="btn small" href="#/vq/' + esc(sub.id) + '/gq/' + encodeURIComponent(r.id) + '">حل أسئلة القاعدة</a></div>';
  }
  html += '</article>';
  return html;
}
function bindRuleToggles() {
  Array.prototype.forEach.call(view.querySelectorAll('.rulehead'), function (btn) {
    btn.addEventListener('click', function () {
      var art = btn.parentNode;
      var open = art.getAttribute('data-open') === '1';
      art.setAttribute('data-open', open ? '0' : '1');
      btn.setAttribute('aria-expanded', open ? 'false' : 'true');
      var body = art.querySelector('.rbody');
      if (body) body.classList.toggle('clamp', open);
      var pts = art.querySelector('.rpoints');
      if (pts) pts.hidden = open;
      var src = art.querySelector('.rsrc');
      if (src) src.hidden = open;
      var chev = art.querySelector('.chev');
      if (chev) chev.textContent = open ? '+' : '−';
    });
  });
}
var CUM_YEARS = ['إعدادي', 'أولى ثانوي', 'تانية ثانوي'];
function cumOf(sub) { return (sub && sub.cum) || []; }
function cumYearOrder(r) { var i = CUM_YEARS.indexOf(r && r.year); return i < 0 ? 99 : i; }
function renderCum(sid) {
  var sub = sid ? subjectById(sid) : null;
  if (!sub || !cumOf(sub).length) { go('#/'); return; }
  var items = cumOf(sub).slice().sort(function (a, b) { return cumYearOrder(a) - cumYearOrder(b); });
  var yrs = CUM_YEARS.filter(function (y) {
    return items.some(function (r) { return r.year === y; });
  });
  setTop(true, 'قواعد تراكمية', sub.name);
  var html = '<div class="card"><p class="note">قواعد من سنوات سابقة بيتوقعها الكتاب ويعتمد عليها، منفصلة عن قواعد الكتاب في أهم الأفكار. دوس على أي قاعدة تتفتح لك بتفاصيلها ومصدرها.</p>';
  html += '<div class="meta">' + metaLine([ar(items.length) + ' قاعدة', yrs.join(' · ')]) + '</div>';
  html += '<div class="filters"><a class="chip" href="#/s/' + esc(sid) + '">رجوع لمادة ' + esc(sub.name) + '</a></div>';
  html += '</div>';
  var lastY = null;
  items.forEach(function (r) {
    if (r.year !== lastY) {
      var n = items.filter(function (x) { return x.year === r.year; }).length;
      html += '<h2 class="section">' + esc(r.year) + ' <span class="cnt">(' + ar(n) + ')</span></h2>';
      lastY = r.year;
    }
    html += ruleCard(sub, r, false);
  });
  view.innerHTML = html;
  bindRuleToggles();
}
function renderVQ(sid, kind, vid, pos) {
  var sub = subjectById(sid);
  var lid = kind + '/' + vid;
  var vl = sub ? virtualLesson(sub, lid) : null;
  if (!vl) { replaceGo(sub ? '#/s/' + sid : '#/'); return; }
  var bank = vl.questions;
  var back = virtualHome(sub, lid);
  var r0 = rec(sub.id, vl.id);
  if (r0.attempt && attemptFinished(r0.attempt)) r0.attempt = null;
  var a = attemptOf(sub, vl, true);
  if (!a) { replaceGo(back); return; }
  if (pos < 0) pos = 0;
  if (pos >= a.qs.length) { replaceGo(back); return; }
  a.pos = pos;
  saveProgress();
  var qi = a.qs[pos], q = bank[qi];
  var qbase = '#/vq/' + sid + '/' + kind + '/' + encodeURIComponent(vid);
  attemptView({
    q: q, pos: pos, total: a.qs.length, lesson: vl,
    topSub: vl.title,
    order: (a.orders && a.orders[pos]) || q.options.map(function (_, i) { return i; }),
    chosen: a.picks[qi],
    nextHref: pos + 1 < a.qs.length ? qbase + '/q/' + (pos + 1) : back,
    nextLabel: pos + 1 < a.qs.length ? 'السؤال اللي بعده' : 'خلصت الأسئلة',
    onPick: function (oi) {
      var rr = rec(sub.id, vl.id);
      if (!rr.attempt) return;
      rr.attempt.picks[qi] = oi;
      rr.answers[qi] = oi;
      noteAnswer(sub.id, vl.id, qi, oi, typeof q.answer === 'number' ? q.answer : null);
      saveProgress();
      renderVQ(sid, kind, vid, pos);
    }
  });
}
function renderSkillEntries(sid, skill) {
  var sub = subjectById(sid);
  if (!sub) { go('#/'); return; }
  var list = skillEntriesOf(sub, skill);
  setTop(true, 'مهارات ' + typeLabel(skill), sub.name);
  if (curTerm() === 2 && !skillShared(skill)) {
    view.innerHTML = '<div class="card"><div class="empty"><div class="big">مهارات ' + esc(typeLabel(skill)) + ' — ترم أول</div>' +
      'المهارات دي في منهج الترم الأول بس. مهارات القراءة والكتابة والمقال موجودة في الترمين.' +
      '</div></div><div class="card"><div class="btnrow"><a class="btn ghost" href="#/s/' + esc(sid) + '">رجوع للمادة</a></div></div>';
    return;
  }
  var qn = skillQsAll(sub).filter(function (q) { return q && q.type === skill; }).length;
  var html = '<div class="card"><p class="note">كل مدخل فيه الهيكل خطوة بخطوة والعبارات الجاهزة والأخطاء الشائعة ومثال إجابة كامل، وأسئلته تحته.</p>';
  html += '<div class="meta">' + metaLine([ar(list.length) + ' مدخل', qn ? ar(qn) + ' سؤال' : 'مفيش أسئلة']) + '</div>';
  html += '<div class="filters"><a class="chip" href="#/s/' + esc(sid) + '">رجوع للمادة</a></div></div>';
  if (!list.length) {
    html += '<div class="card"><div class="empty"><div class="big">لسه مفيش مداخل هنا</div>المداخل هتظهر أول ما تتنزل.</div></div></div>';
    view.innerHTML = html;
    return;
  }
  html += '<div class="list">';
  list.forEach(function (e, i) {
    var n = skillQsOfEntry(sub, e.id).length;
    html += '<a class="card lesson" href="#/s/' + esc(sid) + '/e/' + encodeURIComponent(e.id) + '">';
    html += '<div class="num">' + ar(i + 1) + '</div>';
    html += '<div class="body"><div class="title" dir="auto">' + esc(e.title) + '</div>';
    if (e.title_ar) html += '<div class="meta arline" dir="auto" style="font-size:13px">' + esc(e.title_ar) + '</div>';
    html += '<div class="meta">' + metaLine([n ? ar(n) + ' سؤال' : 'مفيش أسئلة', 'الهيكل والعبارات ومثال إجابة']) + '</div>';
    html += '</div></a>';
  });
  html += '</div>';
  view.innerHTML = html;
}

function renderSkillEntry(sid, eid) {
  var sub = subjectById(sid), e = skillEntryById(sub, eid);
  if (!sub || !e) { go(sub ? '#/s/' + sid : '#/'); return; }
  setTop(true, e.title, sub.name + ' — مهارات ' + typeLabel(e.skill));
  if (curTerm() === 2 && !skillShared(e.skill)) {
    view.innerHTML = '<div class="card"><div class="empty"><div class="big">المدخل ده في الترم الأول</div>' +
      'المدخل ده من مهارات الترم الأول. مهارات القراءة والكتابة والمقال موجودة في الترمين.' +
      '</div></div><div class="card"><div class="btnrow"><a class="btn ghost" href="#/s/' + esc(sid) + '">رجوع للمادة</a></div></div>';
    return;
  }
  var qs = skillQsOfEntry(sub, eid);
  var html = '<div class="card">';
  if (e.title_ar) html += '<div class="arline artitle" dir="auto">' + esc(e.title_ar) + '</div>';
  html += '<div class="meta">' + metaLine([typeLabel(e.skill), qs.length ? ar(qs.length) + ' سؤال' : 'مفيش أسئلة']) + '</div>';
  if (e.body) html += '<p dir="auto" style="color:var(--ink);font-size:15px">' + esc(e.body) + '</p>';
  if (e.body_ar) html += '<p class="arline" dir="auto">' + esc(e.body_ar) + '</p>';
  if (e.source) html += '<p class="src">المصدر: ' + esc(e.source) + '</p>';
  html += '</div>';
  if (e.structure && e.structure.length) {
    html += '<div class="card"><h2>الهيكل خطوة بخطوة</h2><ol class="ideas">';
    e.structure.forEach(function (t) { html += '<li dir="auto">' + esc(t) + '</li>'; });
    html += '</ol></div>';
  }
  if (e.phrases && e.phrases.length) {
    html += '<div class="card"><h2>عبارات جاهزة</h2><ul class="phrases">';
    e.phrases.forEach(function (t) { html += '<li dir="auto">' + esc(t) + '</li>'; });
    html += '</ul></div>';
  }
  if (e.mistakes && e.mistakes.length) {
    html += '<div class="card"><h2>أخطاء شائعة</h2><ul class="mistakes">';
    e.mistakes.forEach(function (t) { html += '<li dir="auto">' + esc(t) + '</li>'; });
    html += '</ul></div>';
  }
  if (e.model_answer) {
    html += '<div class="card"><h2>مثال إجابة كامل</h2><div class="model" dir="auto">' + esc(e.model_answer) + '</div></div>';
  }
  if (qs.length) {
    var r = rec(sub.id, 'sk/' + eid);
    var answered = answeredKeys(r).length;
    html += '<div class="card"><h2>أسئلة المدخل</h2>';
    html += '<p class="meta">' + metaLine([ar(qs.length) + ' سؤال', answered ? 'حلّيت ' + ar(answered) : 'لسه ما بدأتش']) + '</p>';
    html += '<div class="btnrow"><a class="btn" href="#/vq/' + esc(sid) + '/sk/' + encodeURIComponent(eid) + '">حل أسئلة المدخل</a></div>';
    html += '</div>';
  }
  view.innerHTML = html;
}

function ideaSectionId(sub, r) {
  if (!sub || !r) return '';
  var secs = sectionsOf(sub);
  if (!secs.length) return '';
  function has(id) {
    return secs.some(function (x) { return x.id === id; });
  }
  var sk = String(r.skill || '');
  var hay = (sk + ' ' + (r.tags || []).join(' ') + ' ' + String(r.source || '')).toLowerCase();
  if (sub.id === 'arabic') {
    if (sk === 'نحو' && has('nahw')) return 'nahw';
    if (sk === 'بلاغة' && has('balagha')) return 'balagha';
    if (sk === 'تعبير' && has('tabir')) return 'tabir';
    if (sk === 'أدب ونصوص' && has('nusus')) return 'nusus';
    if (has('nusus') && /أدب|نصوص|شعر|نثر/.test(hay)) return 'nusus';
    if (has('tabir') && /تعبير|إنشاء/.test(hay)) return 'tabir';
    if (has('balagha') && /بلاغ/.test(hay)) return 'balagha';
    if (has('units') && /قراءة|الوحدة/.test(hay)) return 'units';
    if (has('nahw') && /نحو|إملاء/.test(hay)) return 'nahw';
    return '';
  }
  if (sub.id === 'english') {
    if (sk === 'writing' && has('writing')) return 'writing';
    if (sk === 'criticism' && has('novel')) return 'novel';
    if (has('novel') && /novel|chapter|story|الرواية/.test(hay)) return 'novel';
    if (has('units')) return 'units';
    return '';
  }
  for (var i = 0; i < secs.length; i++) {
    var t = sectionTitle(secs[i]);
    if (t && hay.indexOf(t.toLowerCase()) >= 0) return secs[i].id;
  }
  return '';
}
function renderIdeas(sid, secId, skillId) {
  var sub = sid ? subjectById(sid) : null;
  if (sid && !sub) { go('#/ideas'); return; }
  var skills = sub ? ideaSkills(sub) : [];
  var skillCnt = {};
  if (sub) ideasOf(sub).forEach(function (r) {
    if (r.skill && inIdeaTerm(sub, r)) skillCnt[r.skill] = (skillCnt[r.skill] || 0) + 1;
  });
  var useSkills = skills.length > 1;
  var secDriven = !!(sub && sub.id === 'arabic' && sectionsOf(sub).length);
  var showSkills = useSkills && !(secDriven && !skillId);
  var years = sub ? ideaYears(sub) : [];
  var items = sid
    ? ideasOf(sub).filter(function (r) { return inIdeaTerm(sub, r); }).map(function (r) { return { sub: sub, rule: r }; })
    : allIdeas();
  items = items.filter(function (it) {
    return !YEAR_SECTIONS[it.rule.secId || ''] || inYear(it.rule);
  });
  var iy = ideasYear();
  if (iy && years.indexOf(iy) < 0) { PROGRESS.ideasYear = 0; saveProgress(); iy = 0; }
  if (years.length && iy) {
    items = items.filter(function (it) {
      var y = it.rule.year;
      if (y === undefined || y === null || y === '') return false;
      return yearOf(it.rule) === iy;
    });
  }
  var yearItems = items.slice();
  if (skillId) {
    items = items.filter(function (it) { return it.rule.skill === skillId; });
  }
  if (secDriven && !showSkills) {
    var secOrder = {};
    sectionsOf(sub).forEach(function (x, i) { secOrder[x.id] = i; });
    items = items.map(function (it, i) { return { it: it, i: i }; }).sort(function (a, b) {
      var x = secOrder[ideaSectionId(sub, a.it.rule)], y = secOrder[ideaSectionId(sub, b.it.rule)];
      x = (x === undefined ? 99 : x); y = (y === undefined ? 99 : y);
      if (x !== y) return x - y;
      return a.i - b.i;
    }).map(function (x) { return x.it; });
  } else if (useSkills) {
    var skOrder = {};
    skills.forEach(function (sk, i) { skOrder[sk] = i; });
    items = items.map(function (it, i) { return { it: it, i: i }; }).sort(function (a, b) {
      var x = skOrder[a.it.rule.skill], y = skOrder[b.it.rule.skill];
      x = (x === undefined ? 99 : x); y = (y === undefined ? 99 : y);
      if (x !== y) return x - y;
      var ux = a.it.rule.unit === undefined ? 999 : +a.it.rule.unit;
      var uy = b.it.rule.unit === undefined ? 999 : +b.it.rule.unit;
      if (ux !== uy) return ux - uy;
      return a.i - b.i;
    }).map(function (x) { return x.it; });
  }
  if (sid && secId && sub) {
    items = items.filter(function (it) { return ideaSectionId(sub, it.rule) === secId; });
  }
  setTop(true, 'أهم الأفكار', (sid ? (sub ? sub.name : '') : 'كل المواد') + (curTerm() === 2 ? ' — ' + termName() : ''));
  var hasSrc = items.some(function (it) { return !!it.rule.source; });
  var noteTxt = hasSrc
    ? 'قواعد ثابتة ومكتوبة بمصدرها. دوس على أي قاعدة تتفتح لك بتفاصيلها ومصدرها.'
    : 'القواعد الثابتة اللي متتغيرش، مجموعة من ملخصات الدروس وأهم أفكارها. دوس على أي قاعدة تتفتح لك بتفاصيلها.';
  var html = '<div class="card"><p class="note">' + noteTxt + '</p>';
  html += '<div class="meta">' + metaLine([ar(items.length) + ' قاعدة', sid && sub ? sub.name : (DATA.subjects || []).length + ' مواد']) + '</div>';
  if (!sid) {
    html += '<div class="filters">';
    html += '<a class="chip on" href="#/ideas">الكل</a>';
    (DATA.subjects || []).forEach(function (s) {
      html += '<a class="chip" href="#/ideas/' + esc(s.id) + '">' + esc(s.name) + ' <span class="cnt">(' + ar(ideasOf(s).length) + ')</span></a>';
    });
    html += '</div>';
  } else {
    html += '<div class="filters"><a class="chip" href="#/ideas">كل المواد</a>';
    (DATA.subjects || []).forEach(function (s) {
      html += '<a class="chip' + (s.id === sid && !secId ? ' on' : '') + '" href="#/ideas/' + esc(s.id) + '">' + esc(s.name) + '</a>';
    });
    html += '</div>';
    if (showSkills) {
      html += '<div class="filters"><a class="chip' + (!skillId ? ' on' : '') + '" href="#/ideas/' + esc(sid) + '">كل المهارات</a>';
      skills.forEach(function (sk) {
        var n = skillCnt[sk] || 0;
        html += '<a class="chip' + (skillId === sk ? ' on' : '') + '" href="#/ideas/' + esc(sid) + '/sk/' + encodeURIComponent(sk) + '">' + esc(skillLabel(sk)) + ' <span class="cnt">(' + ar(n) + ')</span></a>';
      });
      html += '</div>';
    }
  }
  if (sid && sub && sectionsOf(sub).length) {
    var secCount = {};
    yearItems.forEach(function (it) {
      var k = ideaSectionId(sub, it.rule);
      if (k) secCount[k] = (secCount[k] || 0) + 1;
    });
    var shownSecs = sectionsOf(sub).filter(function (x) { return secCount[x.id]; });
    if (shownSecs.length > 1) {
      html += '<div class="filters"><a class="chip' + (!secId ? ' on' : '') + '" href="#/ideas/' + esc(sid) + '">كل الأقسام <span class="cnt">(' + ar(yearItems.length) + ')</span></a>';
      shownSecs.forEach(function (x) {
        html += '<a class="chip' + (secId === x.id ? ' on' : '') + '" href="#/ideas/' + esc(sid) + '/se/' + esc(x.id) + '">' +
          esc(sectionTitle(x)) + ' <span class="cnt">(' + ar(secCount[x.id]) + ')</span></a>';
      });
      html += '</div>';
    }
  }
  if (years.length) {
    html += '<div class="filters years">';
    var ybase = '#/ideas/' + esc(sid) + (secId ? '/se/' + esc(secId) : (skillId ? '/sk/' + encodeURIComponent(skillId) : ''));
    html += '<a class="chip' + (!iy ? ' on' : '') + '" href="' + ybase + '/y/0">كل السنين</a>';
    years.forEach(function (y) {
      html += '<a class="chip' + (iy === y ? ' on' : '') + '" href="' + ybase + '/y/' + y + '">' + esc(yearName(y)) + '</a>';
    });
    html += '</div>';
  }
  html += '</div>';
  if (!items.length) {
    html += '<div class="card"><div class="empty"><div class="big">' + (curTerm() === 2 && !iy && !skillId && !secId ? 'الترم التاني — قريب' : ((iy || skillId || secId) ? 'مفيش قواعد مطابقة للفلتر ده' : 'لسه مفيش قواعد')) + '</div>' +
      (curTerm() === 2 && !iy && !skillId && !secId
        ? 'أهم أفكار ' + esc(sub ? sub.name : '') + ' للترم التاني لسه مش متنزلة. هتظهر هنا أول ما توصل.'
        : ((iy || skillId || secId) ? 'الفلتر اللي مختاره مش لاقي حاجة. جرّب «كل السنين» أو «كل المهارات» أو «كل الأقسام».' : 'أهم أفكار المادة هتظهر هنا أول ما تتضاف.')) + '</div></div>';
    view.innerHTML = html;
    return;
  }
  var lastGroup = null, lastUnit = null;
  items.forEach(function (it) {
    var g, gN = 0;
    if (!sid) {
      g = it.sub.name;
    } else if (showSkills && it.rule.skill) {
      g = skillLabel(it.rule.skill);
      gN = skillCnt[it.rule.skill] || 0;
    } else if (sectionsOf(sub).length) {
      var sId = ideaSectionId(sub, it.rule);
      var sObj = sId ? sectionById(sub, sId) : null;
      g = sObj ? sectionTitle(sObj) : 'مش مقسم';
      gN = sId ? yearItems.filter(function (x) { return ideaSectionId(sub, x.rule) === sId; }).length : 0;
    } else {
      g = it.rule.sec || '';
    }
    if (g !== lastGroup) {
      html += '<h2 class="section">' + esc(g || it.sub.name) + (gN ? ' <span class="cnt">(' + ar(gN) + ')</span>' : '') + '</h2>';
      lastGroup = g;
      lastUnit = null;
    }
    if (sid && it.rule.unit !== undefined && it.rule.unit !== null && it.rule.unit !== '') {
      if (it.rule.unit !== lastUnit) {
        var uN = items.filter(function (x) { return x.rule.unit === it.rule.unit && x.rule.skill === it.rule.skill; }).length;
        html += '<h3 class="subunit">الوحدة ' + esc(ar(it.rule.unit)) + ' <span class="cnt">(' + ar(uN) + ')</span></h3>';
        lastUnit = it.rule.unit;
      }
    }
    html += ruleCard(it.sub, it.rule, false);
  });
  view.innerHTML = html;
  bindRuleToggles();
}

/* ---------- install + offline ---------- */
function isStandalone() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
}
function dismissed() {
  try { return localStorage.getItem(K_INSTALL) === '1'; } catch (e) { return false; }
}
function renderInstallSlot() {
  var slot = document.getElementById('installSlot');
  if (!slot || isStandalone() || dismissed()) return;
  var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  var html = '<div class="card install"><h2>ثبّت التطبيق على شاشتك</h2>';
  if (installEvent) {
    html += '<p>يفتح زي أي تطبيق، من غير شريط المتصفح، وشغال من غير نت.</p>';
    html += '<button class="btn" id="doInstall" type="button">تثبيت</button>';
  } else if (isIOS) {
    html += '<p>من سفاري: اضغط زرار المشاركة (المربع اللي فوقه سهم)، وانزل واختار «إضافة إلى الشاشة الرئيسية».</p>';
  } else {
    html += '<p>من قايمة المتصفح (⋮) اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</p>';
  }
  html += '<button class="dismiss" id="dismissInstall" type="button">مش دلوقتي</button></div>';
  slot.innerHTML = html;
  var di = document.getElementById('doInstall');
  if (di) di.addEventListener('click', function () {
    installEvent.prompt();
    installEvent.userChoice.then(function () { installEvent = null; renderInstallSlot(); });
  });
  var dsm = document.getElementById('dismissInstall');
  if (dsm) dsm.addEventListener('click', function () {
    try { localStorage.setItem(K_INSTALL, '1'); } catch (e) {}
    slot.innerHTML = '';
  });
}

window.addEventListener('beforeinstallprompt', function (e) {
  e.preventDefault();
  installEvent = e;
  renderInstallSlot();
});
window.addEventListener('appinstalled', function () { installEvent = null; renderInstallSlot(); });

function netState() {
  netbar.hidden = navigator.onLine !== false;
}
window.addEventListener('online', netState);
window.addEventListener('offline', netState);

/* ---------- boot ---------- */
function boot() {
  netState();
  seedHomeEntry();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
  fetch(DATA_URL, { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (json) {
      DATA = json;
      try { localStorage.setItem(K_DATA, JSON.stringify(json)); } catch (e) {}
      sanitizeProgress();
      render();
      entered();
    })
    .catch(function () {
      var cached = null;
      try { cached = localStorage.getItem(K_DATA); } catch (e) {}
      if (cached) {
        DATA = JSON.parse(cached);
        offlineCopy = true;
        sanitizeProgress();
        render();
        entered();
      } else {
        view.innerHTML = '<div class="card"><div class="empty"><div class="big">محتاج نت أول مرة</div>افتح التطبيق والنت شغال مرة واحدة، وبعدها هيشتغل من غير نت.</div></div>';
        entered();
      }
    });
}
boot();
