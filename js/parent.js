// الدخول وفضاء الولي
import { $, V, S, auth, db, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail,
  esc, opt, msg, col, dc, all, query, where, getDoc, writeBatch, serverTimestamp, explain, avg, fx, J, normCode, fmtCode, sha256hex } from './core.js';

export function authView() {
  V.innerHTML = `<div class="card"><h2>تسجيل الدخول</h2>${S.pendingCode ? '<p class="al">لربط ابنكم: ادخلوا إلى حسابكم أو أنشئوا حساباً جديداً.</p>' : ''}<div class="row"><input id="em" type="email" dir="ltr" placeholder="البريد الإلكتروني" autocomplete="username"><input id="pw" type="password" dir="ltr" placeholder="كلمة السر" autocomplete="current-password"></div><div class="row"><button data-a="in">دخول</button><button class="y" data-a="up">إنشاء حساب ولي</button><button data-a="rs">نسيت كلمة السر</button></div><p class="m">حسابات الأساتذة والإدارة تنشئها المؤسسة.</p></div>`;
  let busy = false;
  V.onclick = async e => {
    const a = e.target.closest('button')?.dataset.a; if (!a || busy) return;
    const em = $('#em').value.trim(), pw = $('#pw').value;
    if (!em) return msg('اكتبوا البريد الإلكتروني');
    if (Date.now() < S.lockUntil) return msg('محاولات كثيرة، انتظروا دقيقة');
    busy = true;
    try {
      if (a === 'rs') { await sendPasswordResetEmail(auth, em); msg('إن كان البريد مسجلاً فستصلكم رسالة'); }
      else if (a === 'up') { if (pw.length < 8) return msg('كلمة السر: 8 أحرف فأكثر'); await createUserWithEmailAndPassword(auth, em, pw); }
      else await signInWithEmailAndPassword(auth, em, pw);
    } catch (x) {
      if (++S.fails >= 5) { S.lockUntil = Date.now() + 60e3; S.fails = 0; }
      msg(explain(x));
    } finally { busy = false; }
  };
}

async function linkChild(raw) {
  const code = normCode(raw);
  if (code.length !== 16) return msg('الرمز 16 حرفاً');
  const h = await sha256hex(code), c = (await getDoc(dc('linkCodes', h))).data();
  if (!c || c.used || c.exp.toMillis() < Date.now()) return msg('الرمز غير صالح أو منتهٍ أو مستعمل');
  const uid = S.uid, w = writeBatch(db);
  w.set(dc('links', `${uid}_${c.sid}`), { uid, sid: c.sid, cls: c.cls, h });
  w.set(dc('pc', `${uid}_${c.cls}`), { uid, cls: c.cls, sid: c.sid });
  w.update(dc('linkCodes', h), { used: true, usedBy: uid, usedAt: serverTimestamp() });
  try { await w.commit(); } catch (e) { return msg(e.code === 'permission-denied' ? 'تعذر الربط: ربما هذا الابن مربوط بحسابكم من قبل' : explain(e)); }
  S.pendingCode = ''; msg('تم الربط');
  return true;
}

async function childCard(l) {
  const s = (await getDoc(dc('students', l.sid))).data();
  if (!s) return '';
  const [cls, G, abs, al] = await Promise.all([
    getDoc(dc('classes', s.cls)),
    all(col('students', l.sid, 'grades')),
    all(query(col('students', l.sid, 'absences'), where('y', '==', S.year))),
    all(query(col('alerts'), where('cls', '==', s.cls))),
  ]);
  const c = cls.data() || {}, tt = c.tt || {}, { days, slots, terms } = S.cfg;
  const alerts = al.filter(a => a.y === S.year).sort((a, b) => b.ts - a.ts).slice(0, 10);
  const grades = terms.map(([t, name]) => {
    const R = G.filter(g => g.y === S.year && g.t === t);
    return R.length ? `<h3>${esc(name)}</h3><div class="wrap"><table><tr><th>المادة</th><th>فرض 1</th><th>فرض 2</th><th>اختبار</th><th>المعدل</th><th>ملاحظة</th></tr>${R.map(g => `<tr><td>${esc(g.s)}</td><td>${fx(g.d1)}</td><td>${fx(g.d2)}</td><td>${fx(g.ex)}</td><td>${fx(avg(g))}</td><td>${esc(g.obs)}</td></tr>`).join('')}</table></div>` : '';
  }).join('');
  const table = Object.keys(tt).length ? `<div class="wrap"><table><tr><th></th>${days.map(d => `<th>${esc(d)}</th>`).join('')}</tr>${[...Array(slots)].map((_, i) => `<tr><th>${i + 1}</th>${days.map((_, d) => `<td>${esc(tt[d + '_' + i])}</td>`).join('')}</tr>`).join('')}</table></div>` : '<p class="m">لم يُنشر بعد.</p>';
  return `<div class="hero"><h2>${esc(s.last)} ${esc(s.first)}</h2><div>${esc(c.name)} — ${esc(S.year)}</div></div>
    ${alerts.map(a => `<div class="al"><small>${esc(a.date)}</small>${esc(a.text)}</div>`).join('')}
    <div class="card"><h3>النقاط</h3>${grades || '<p class="m">لا توجد نقاط بعد.</p>'}</div>
    <div class="card wrap"><h3>الغيابات (${abs.length})</h3>${abs.length ? `<table><tr><th>التاريخ</th><th>الحالة</th><th>ملاحظة</th></tr>${abs.sort((a, b) => b.date.localeCompare(a.date)).map(x => `<tr><td>${esc(x.date)}</td><td>${J(x.j)}</td><td>${esc(x.note)}</td></tr>`).join('')}</table>` : '<p class="m">لا توجد غيابات.</p>'}</div>
    <div class="card"><h3>استعمال الزمن</h3>${table}</div>`;
}

export async function parentHome() {
  const uid = S.uid;
  V.innerHTML = '<p class="m">جارٍ التحميل…</p>';
  const L = await all(query(col('links'), where('uid', '==', uid)));
  const cards = await Promise.allSettled(L.map(childCard));
  if (uid !== S.uid) return;                       // تبدّل الحساب أثناء التحميل
  V.innerHTML = `<div class="card np"><h3>ربط ابن برمز</h3><div class="row"><input id="k" dir="ltr" maxlength="24" placeholder="XXXX-XXXX-XXXX-XXXX" value="${esc(fmtCode(S.pendingCode))}"><button data-a="link">ربط</button></div></div>
    ${cards.map(r => r.status === 'fulfilled' ? r.value : `<div class="card"><p class="err">تعذر تحميل بيانات أحد الأبناء: ${esc(explain(r.reason))}</p></div>`).join('') || '<div class="card"><p class="m">لم يُربط أي ابن بعد. اطلبوا رمز الربط من إدارة المؤسسة.</p></div>'}`;
  let busy = false;
  V.onclick = async e => {
    if (e.target.closest('button')?.dataset.a !== 'link' || busy) return;
    busy = true;
    try { if (await linkChild($('#k').value)) await parentHome(); }
    catch (x) { msg(explain(x)); }
    finally { busy = false; }
  };
}
