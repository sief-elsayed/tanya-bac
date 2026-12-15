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
  if (p[0] === 's' && p[2] === 'l' && p[4] === 'q') return renderQuestion(p[1], p[3], parseInt(p[5], 10) || 0);
  if (p[0] === 's' && p[2] === 'l' && p[4] === 'r') return renderResult(p[1], p[3]);
  if (p[0] === 's' && p[2] === 'l') return renderLesson(p[1], p[3]);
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
      chips += '<span class="chip">' + ar(qs.length) + ' أسئلة</span>';
      if (answered) chips += '<span class="chip gold">' + ar(right) + ' صح من ' + ar(answered) + '</span>';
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
    var r = PROGRESS[sub.id + '/' + lesson.id];
    var answered = 0;
    if (r && r.answers) {
      Object.keys(r.answers).forEach(function (k) { if (r.answers[k] !== null && r.answers[k] !== undefined) answered++; });
    }
    html += '<div class="card"><h2>التقييم الأسبوعي</h2>';
    html += '<p class="meta">' + metaLine([ar(qs.length) + ' أسئلة', answered ? 'حلّيت ' + ar(answered) : '']) + '</p>';
    html += '<div class="btnrow"><a class="btn" href="#/s/' + esc(sub.id) + '/l/' + esc(lesson.id) + '/q/0">' +
            (answered ? 'كمّل الأسئلة' : 'ابدأ الأسئلة') + '</a></div>';
    if (answered) html += '<div class="btnrow"><a class="btn ghost" href="#/s/' + esc(sub.id) + '/l/' + esc(lesson.id) + '/r">شوف نتيجتك</a></div>';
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

function renderQuestion(sid, lid, idx) {
  var sub = subjectById(sid), lesson = lessonById(sub, lid);
  if (!sub || !lesson) { go('#/'); return; }
  var qs = questionsOf(lesson);
  if (!qs.length) { go('#/s/' + sid + '/l/' + lid); return; }
  if (idx >= qs.length) { go('#/s/' + sid + '/l/' + lid + '/r'); return; }
  var q = qs[idx];
  var r = rec(sub.id, lesson.id);
  var chosen = r.answers[idx];
  var hasChosen = chosen !== null && chosen !== undefined;
  var hasKey = typeof q.answer === 'number';

  setTop(true, 'السؤال ' + ar(idx + 1) + ' من ' + ar(qs.length), lesson.title);
  var html = '<div class="card">';
  var originChip = q.origin === 'practice'
    ? '<span class="chip">تدريب من عندنا</span>'
    : '<span class="chip gold">سؤال وزاري</span>';
  html += '<div class="qhead"><span>' + originChip + '</span><span>' + ar(idx + 1) + '/' + ar(qs.length) + '</span></div>';
  html += '<p class="qtext" dir="auto">' + esc(q.q) + '</p><ul class="opts">';
  (q.options || []).forEach(function (opt, i) {
    var cls = 'opt';
    if (hasChosen) {
      if (hasKey && i === q.answer) cls += ' correct';
      else if (i === chosen) cls += ' wrong';
      else cls += ' dim';
    }
    html += '<li><button class="' + cls + '" type="button" data-i="' + i + '"' + (hasChosen ? ' disabled' : '') + '>' +
            '<span class="letter">' + esc(LETTERS[i] || (i + 1)) + '</span><span dir="auto">' + esc(opt) + '</span></button></li>';
  });
  html += '</ul>';

  if (hasChosen) {
    var ok = hasKey && chosen === q.answer;
    html += '<div class="feedback ' + (hasKey ? (ok ? 'ok' : 'bad') : '') + '">';
    if (hasKey) {
      html += '<div class="verdict ' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'إجابتك صح' : 'إجابتك غلط — الصح: ' + esc(LETTERS[q.answer] || (q.answer + 1))) + '</div>';
    } else {
      html += '<div class="verdict">مفيش إجابة رسمية منشورة للسؤال ده</div>';
    }
    if (q.explain) html += '<p dir="auto">' + esc(q.explain) + '</p>';
    if (q.source) html += '<div class="src">' + esc(q.source) + '</div>';
    html += '</div>';
    var next = idx + 1 < qs.length ? ('#/s/' + sid + '/l/' + lid + '/q/' + (idx + 1)) : ('#/s/' + sid + '/l/' + lid + '/r');
    html += '<div class="btnrow"><a class="btn" href="' + next + '">' + (idx + 1 < qs.length ? 'السؤال اللي بعده' : 'شوف نتيجتك') + '</a></div>';
  }
  html += '</div>';
  view.innerHTML = html;

  Array.prototype.forEach.call(view.querySelectorAll('.opt'), function (btn) {
    btn.addEventListener('click', function () {
      if (hasChosen) return;
      var i = +btn.getAttribute('data-i');
      var rr = rec(sub.id, lesson.id);
      rr.answers[idx] = i;
      saveProgress();
      renderQuestion(sid, lid, idx);
    });
  });
}

function renderResult(sid, lid) {
  var sub = subjectById(sid), lesson = lessonById(sub, lid);
  if (!sub || !lesson) { go('#/'); return; }
  var qs = questionsOf(lesson);
  var r = PROGRESS[sub.id + '/' + lesson.id] || { answers: {} };
  var answered = 0, right = 0;
  qs.forEach(function (q, i) {
    var v = r.answers ? r.answers[i] : null;
    if (v === null || v === undefined) return;
    answered++;
    if (typeof q.answer === 'number' && q.answer === v) right++;
  });
  setTop(true, 'النتيجة', lesson.title);
  var html = '<div class="card"><div class="score"><div class="num">' + ar(right) + ' من ' + ar(qs.length) + '</div>';
  html += '<div class="lbl">' + (answered < qs.length ? 'حلّيت ' + ar(answered) + ' لحد دلوقتي' : 'خلصت أسئلة الدرس') + '</div></div>';
  html += '<ul class="review">';
  qs.forEach(function (q, i) {
    var v = r.answers ? r.answers[i] : null;
    var done = v !== null && v !== undefined;
    var ok = done && typeof q.answer === 'number' && q.answer === v;
    var mark = !done ? '<span class="mark none">–</span>' : (ok ? '<span class="mark ok">✓</span>' : '<span class="mark bad">✗</span>');
    var short = String(q.q || '').slice(0, 70);
    html += '<li>' + mark + '<span dir="auto">' + esc(short) + (String(q.q || '').length > 70 ? '…' : '') + '</span></li>';
  });
  html += '</ul>';
  html += '<div class="btnrow"><a class="btn" href="#/s/' + esc(sid) + '/l/' + esc(lid) + '/q/0">أعد المحاولة</a></div>';
  html += '<div class="btnrow"><a class="btn ghost" href="#/s/' + esc(sid) + '/l/' + esc(lid) + '">رجوع للدرس</a></div>';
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
