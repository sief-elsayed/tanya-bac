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

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function ar(n) {
  return String(n).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; });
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
function rec(sid, lid) {
  var k = sid + '/' + lid;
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
function answeredKeys(r) {
  var out = [];
  Object.keys((r && r.answers) || {}).forEach(function (k) {
    var v = r.answers[k];
    if (v !== null && v !== undefined) out.push(+k);
  });
  return out;
}
function attemptTarget(bankSize) { return Math.min(5, bankSize); }
function startAttempt(sub, lesson) {
  var bank = questionsOf(lesson);
  var n = bank.length;
  if (!n) return null;
  var r = rec(sub.id, lesson.id);
  var seen = answeredKeys(r);
  var unseen = [];
  for (var i = 0; i < n; i++) { if (seen.indexOf(i) < 0) unseen.push(i); }
  var target = attemptTarget(n);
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
function sectionPool(sub, sec) {
  var out = [];
  (sec.lessons || []).forEach(function (l) {
    questionsOf(l).forEach(function (q, qi) { out.push({ lid: l.id, qi: qi }); });
  });
  return out;
}
function itemKey(it) { return it.lid + ':' + it.qi; }
function sectionRec(sid, secId) {
  var k = 'sec:' + sid + '/' + secId;
  if (!PROGRESS[k] || typeof PROGRESS[k] !== 'object') PROGRESS[k] = {};
  return PROGRESS[k];
}
function startSectionAttempt(sub, sec) {
  var pool = sectionPool(sub, sec);
  if (!pool.length) return null;
  var recS = sectionRec(sub.id, sec.id);
  var unseen = [], seen = [];
  pool.forEach(function (it) {
    var l = lessonById(sub, it.lid);
    var r = l ? rec(sub.id, l.id) : null;
    var v = r && r.answers ? r.answers[it.qi] : null;
    (v === null || v === undefined ? unseen : seen).push(it);
  });
  var target = attemptTarget(pool.length);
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
function sectionAttemptOf(sub, sec, autoStart) {
  var recS = sectionRec(sub.id, sec.id);
  if (!recS.attempt || !recS.attempt.items || !recS.attempt.items.length) {
    return autoStart ? startSectionAttempt(sub, sec) : null;
  }
  return recS.attempt;
}
function sectionAnsweredCount(sub, sec) {
  var n = 0;
  (sec.lessons || []).forEach(function (l) {
    var r = rec(sub.id, l.id);
    n += answeredKeys(r).length;
  });
  return n;
}
function subjectById(id) {
  var s = (DATA.subjects || []).filter(function (x) { return x.id === id; });
  return s.length ? s[0] : null;
}
function sectionsOf(sub) { return (sub && sub.sections) || []; }
function sectionTitle(sec) { return (sec && (sec.title || sec.name)) || ''; }
function allLessons(sub) {
  var secs = sectionsOf(sub);
  if (secs.length) {
    var out = [];
    secs.forEach(function (sec) {
      (sec.lessons || []).forEach(function (l) { out.push(l); });
    });
    return out;
  }
  return (sub && sub.lessons) || [];
}
function lessonById(sub, id) {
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

function subjectStats(sub) {
  var lessons = allLessons(sub);
  var totalQ = 0, answered = 0, ready = 0;
  lessons.forEach(function (l) {
    var qs = questionsOf(l);
    if (qs.length) ready++;
    totalQ += qs.length;
    var r = PROGRESS[sub.id + '/' + l.id];
    if (r && r.answers) {
      Object.keys(r.answers).forEach(function (k) {
        if (r.answers[k] !== null && r.answers[k] !== undefined) answered++;
      });
    }
  });
  return { lessons: lessons.length, ready: ready, totalQ: totalQ, answered: answered, sections: sectionsOf(sub).length };
}

/* ---------- chrome ---------- */
function setTop(show, title, sub) {
  if (!show) { topbar.hidden = true; return; }
  topbar.hidden = false;
  topTitle.textContent = title || '';
  topSub.textContent = sub || '';
  topTitle.dir = 'auto'; topSub.dir = 'auto';
}
backBtn.addEventListener('click', function () { history.back(); });

/* ---------- routing ---------- */
function parts() {
  return location.hash.replace(/^#/, '').split('/').filter(Boolean);
}
function go(hash) { location.hash = hash; }

function render() {
  if (!DATA) return;
  var p = parts();
  if (p[0] === 's' && p[2] === 'l' && p[4] === 'again') {
    var subA = subjectById(p[1]), lesA = lessonById(subA, p[3]);
    if (subA && lesA) startAttempt(subA, lesA);
    return go('#/s/' + p[1] + '/l/' + p[3] + '/q/0');
  }
  if (p[0] === 's' && p[2] === 'l' && p[4] === 'q') return renderQuestion(p[1], p[3], parseInt(p[5], 10) || 0);
  if (p[0] === 's' && p[2] === 'l' && p[4] === 'r') return renderResult(p[1], p[3]);
  if (p[0] === 's' && p[2] === 'l') return renderLesson(p[1], p[3]);
  if (p[0] === 's' && p[2] === 'se' && p[4] === 'c' && p[5] === 'again') {
    var subC = subjectById(p[1]), secC = sectionById(subC, p[3]);
    if (subC && secC) startSectionAttempt(subC, secC);
    return go('#/s/' + p[1] + '/se/' + p[3] + '/c/q/0');
  }
  if (p[0] === 's' && p[2] === 'se' && p[4] === 'c' && p[5] === 'q') return renderCumQuestion(p[1], p[3], parseInt(p[6], 10) || 0);
  if (p[0] === 's' && p[2] === 'se' && p[4] === 'c' && p[5] === 'r') return renderCumResult(p[1], p[3]);
  if (p[0] === 's' && p[2] === 'se') return renderLessons(p[1], p[3]);
  if (p[0] === 's') return renderLessons(p[1]);
  return renderSubjects();
}
window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });

/* ---------- screens ---------- */
function renderSubjects() {
  setTop(false);
  var html = '';
  html += '<div class="hero"><h1>' + esc((DATA.meta && DATA.meta.title) || 'تانية بكالوريا') + '</h1>';
  html += '<p class="track">' + esc((DATA.meta && DATA.meta.track) || '') + '</p>';
  html += '<p class="sub">أهم أفكار كل درس، وأسئلة التقييمات الأسبوعية من كتاب الوزارة، وتصحيح فوري.</p></div>';

  html += '<div id="installSlot"></div>';

  if (offlineCopy) {
    html += '<div class="card"><p class="note">مفيش نت دلوقتي، وده المحتوى المحفوظ على جهازك.</p></div>';
  }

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
    if (sub.kind === 'practice') html += '<div style="margin:2px 0 4px"><span class="chip">تدريب من إعدادنا</span></div>';
    html += '<div class="meta">' + meta + '</div>';
    if (st.totalQ) html += '<div class="bar"><i style="width:' + pct + '%"></i></div>';
    html += '</div></a>';
  });
  html += '</div>';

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

function renderSections(sid) {
  var sub = subjectById(sid);
  if (!sub) { go('#/'); return; }
  setTop(true, sub.name, sub.term ? ('الترم ' + (sub.term === 1 ? 'الأول' : 'التاني') + ' · الأقسام') : 'الأقسام');
  var secs = sectionsOf(sub);
  var html = '';
  if (sub.note) html += '<div class="card"><p class="note" style="font-size:13.5px">' + esc(sub.note) + '</p></div>';
  html += '<div class="list">';
  secs.forEach(function (sec, i) {
    var lessons = sec.lessons || [];
    var totalQ = 0, answered = 0;
    lessons.forEach(function (l) {
      totalQ += questionsOf(l).length;
      var r = PROGRESS[sub.id + '/' + l.id];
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
    if (sec.summary) html += '<div class="meta" style="font-size:12.5px;color:var(--muted)" dir="auto">' + esc(sec.summary) + '</div>';
    html += '<div class="meta">' + meta + '</div>';
    if (totalQ) html += '<div class="bar"><i style="width:' + pct + '%"></i></div>';
    html += '</div></a>';
  });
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
  var html = '';
  if (!lessons.length) {
    html += '<div class="card"><div class="empty"><div class="big">المحتوى لسه مش جاهز</div>' +
            (sec ? 'مفيش دروس متضافة للقسم ده لحد دلوقتي.' : 'مفيش دروس متضافة للمادة دي لحد دلوقتي.') + '</div></div>';
    view.innerHTML = html;
    return;
  }
  if (!sec && sub.note) html += '<div class="card"><p class="note" style="font-size:13.5px">' + esc(sub.note) + '</p></div>';
  if (sec && sec.summary) html += '<div class="card"><p class="note" style="font-size:13.5px" dir="auto">' + esc(sec.summary) + '</p></div>';
  if (sec) {
    var pool = sectionPool(sub, sec);
    if (pool.length) {
      var secBase = '#/s/' + esc(sub.id) + '/se/' + esc(sec.id);
      var secRecA = sectionRec(sub.id, sec.id).attempt;
      var secShim = secRecA ? { qs: secRecA.items.map(itemKey), picks: secRecA.picks } : null;
      html += '<div class="card"><h2>تدريب تراكمي — أسئلة من كل دروس ' + esc(sectionTitle(sec) || 'القسم') + '</h2>';
      html += '<p class="meta">' + metaLine([ar(pool.length) + ' سؤال في البول', 'حلّيت ' + ar(sectionAnsweredCount(sub, sec)) + ' منهم']) + '</p>';
      html += '<p class="note" style="font-size:13px">أسئلة مختلطة من كل دروس القسم، بتتغير وتتخلط في كل محاولة، وبيجيب اللي لسه ما حلّتوش الأول.</p>';
      if (secShim && !attemptFinished(secShim)) {
        html += '<div class="btnrow"><a class="btn" href="' + secBase + '/c/q/' + ar(secRecA.pos) + '">كمّل التدريب</a></div>';
      } else {
        html += '<div class="btnrow"><a class="btn" href="' + secBase + '/c/again">ابدأ تدريب تراكمي</a></div>';
      }
      if (secShim && attemptFinished(secShim)) {
        html += '<div class="btnrow"><a class="btn ghost" href="' + secBase + '/c/r">شوف نتيجة آخر محاولة</a></div>';
      }
      html += '</div>';
    }
  }
  var lastUnit = null;
  lessons.forEach(function (l, i) {
    if (l.unit && l.unit !== lastUnit) {
      lastUnit = l.unit;
      html += '<div class="unit">' + esc(l.unit) + '</div>';
    }
    var qs = questionsOf(l);
    var r = PROGRESS[sub.id + '/' + l.id];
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
    var chips = '';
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

function renderLesson(sid, lid) {
  var sub = subjectById(sid), lesson = lessonById(sub, lid);
  if (!sub || !lesson) { go('#/'); return; }
  var lessonSec = sectionOfLesson(sub, lid);
  setTop(true, lesson.title, lessonSec ? (sectionTitle(lessonSec) || sub.name) : sub.name);
  var ideas = ideasOf(lesson), qs = questionsOf(lesson);
  var html = '';
  if (lesson.unit) html += '<div class="unit" style="margin-top:0">' + esc(lesson.unit) + '</div>';
  if (lesson.page) {
    var partTxt = lesson.part ? ('الجزء ' + (lesson.part === 1 ? 'الأول' : 'التاني') + ' · ') : '';
    html += '<p class="note" style="margin:0 4px 10px">كتاب الوزارة: ' + partTxt + 'ص ' + esc(ar(lesson.page)) + '</p>';
  }

  if (lesson.summary) {
    html += '<div class="card"><h2>خلاصة الدرس</h2><p dir="auto" style="color:var(--ink);font-size:15px">' + esc(lesson.summary) + '</p></div>';
  }

  html += '<div class="card"><h2>أهم الأفكار</h2>';
  if (ideas.length) {
    html += '<ol class="ideas">';
    ideas.forEach(function (t) { html += '<li dir="auto">' + esc(t) + '</li>'; });
    html += '</ol>';
  } else {
    html += '<div class="empty"><div class="big">أفكار الدرس لسه متنزلتش</div>هنحطها هنا لما تتراجع على كتاب الوزارة.</div>';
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
    var target = attemptTarget(qs.length);
    html += '<div class="card"><h2>التقييم الأسبوعي</h2>';
    html += '<p class="meta">' + metaLine([ar(qs.length) + ' سؤال في البنك', 'حلّيت ' + ar(answered) + ' منهم']) + '</p>';
    if (qs.length < 5) {
      html += '<p class="note" style="font-size:13px">بنك الدرس فيه ' + ar(qs.length) + ' أسئلة بس دلوقتي، فالمحاولة بتجيبهم كلهم.</p>';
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
    html += '<div class="card"><h2>التقييم الأسبوعي</h2><div class="empty"><div class="big">لسه مفيش أسئلة للدرس ده</div>الأسئلة بتتضاف من كتاب الأداءات والتقييمات الوزاري، ومش هنحط أسئلة من عندنا.</div></div>';
  }
  if (lesson.video && lesson.video.url) {
    var vt = lesson.video.title || 'فيديو الدرس';
    var vc = lesson.video.channel ? (' — ' + lesson.video.channel) : '';
    html += '<a class="btn ghost" style="margin-top:4px" href="' + esc(lesson.video.url) + '" target="_blank" rel="noopener noreferrer">شوف الفيديو: ' + esc(vt) + esc(vc) + '</a>';
  }
  view.innerHTML = html;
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
  if (o.banner) html += '<p class="banner" dir="auto">' + o.banner + '</p>';
  var originChip = q.origin === 'practice'
    ? '<span class="chip">تدريب من عندنا</span>'
    : '<span class="chip gold">سؤال وزاري</span>';
  html += '<div class="qhead"><span>' + originChip + '</span><span>' + ar(pos + 1) + '/' + ar(a.qs.length) + '</span></div>';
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
    if (q.source) html += '<div class="src">' + esc(q.source) + '</div>';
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
  var originChip = q.origin === 'practice'
    ? '<span class="chip">تدريب من عندنا</span>'
    : '<span class="chip gold">سؤال وزاري</span>';
  html += '<div class="qhead"><span>' + originChip + '</span><span>' + ar(o.pos + 1) + '/' + ar(o.total) + '</span></div>';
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
    if (q.source) html += '<div class="src">' + esc(q.source) + '</div>';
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

function renderCumQuestion(sid, secId, pos) {
  var sub = subjectById(sid), sec = sectionById(sub, secId);
  if (!sub || !sec) { go('#/'); return; }
  var a = sectionAttemptOf(sub, sec, true);
  if (!a) { go('#/s/' + sid + '/se/' + secId); return; }
  if (pos >= a.items.length) { go('#/s/' + sid + '/se/' + secId + '/c/r'); return; }
  a.pos = pos;
  saveProgress();
  var it = a.items[pos];
  var lesson = lessonById(sub, it.lid);
  if (!lesson) { go('#/s/' + sid + '/se/' + secId); return; }
  var q = questionsOf(lesson)[it.qi];
  var key = itemKey(it);
  var base = '#/s/' + sid + '/se/' + secId + '/c';
  attemptView({
    q: q, pos: pos, total: a.items.length,
    banner: 'تدريب تراكمي — أسئلة من كل دروس ' + esc(sectionTitle(sec) || sub.name),
    topSub: 'تدريب تراكمي · ' + (sectionTitle(sec) || sub.name),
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
      saveProgress();
      renderCumQuestion(sid, secId, pos);
    }
  });
}

function renderCumResult(sid, secId) {
  var sub = subjectById(sid), sec = sectionById(sub, secId);
  if (!sub || !sec) { go('#/'); return; }
  var a = sectionAttemptOf(sub, sec, false);
  setTop(true, 'نتيجة التدريب التراكمي', sectionTitle(sec) || sub.name);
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
  var html = '<div class="card"><p class="banner" dir="auto">تدريب تراكمي — أسئلة من كل دروس ' + esc(sectionTitle(sec) || sub.name) + '</p>';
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
  html += '<div class="btnrow"><a class="btn" href="#/s/' + esc(sid) + '/se/' + esc(secId) + '/c/again">محاولة جديدة بأسئلة تانية</a></div>';
  html += '<div class="btnrow"><a class="btn ghost" href="#/s/' + esc(sid) + '/se/' + esc(secId) + '">رجوع للقسم</a></div>';
  html += '</div>';
  view.innerHTML = html;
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
      render();
    })
    .catch(function () {
      var cached = null;
      try { cached = localStorage.getItem(K_DATA); } catch (e) {}
      if (cached) {
        DATA = JSON.parse(cached);
        offlineCopy = true;
        render();
      } else {
        view.innerHTML = '<div class="card"><div class="empty"><div class="big">محتاج نت أول مرة</div>افتح التطبيق والنت شغال مرة واحدة، وبعدها هيشتغل من غير نت.</div></div>';
      }
    });
}
boot();
