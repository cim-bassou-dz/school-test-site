import { $, V, S, ready, cfgMissing, initError, auth, hooks, esc, msg, col, dc, all, query, where, getDoc, onAuthStateChanged, signOut, loadCfg, safeUrl, resetState, stale, explain, normCode, makeGate } from './core.js';
import { authView, parentHome } from './parent.js';
import { stuV, teaV } from './people.js';
import { clsV, absV, visV, alV, cdV, auditV } from './school.js';
import { grV } from './grades.js';

const TABS = { st: ['التلاميذ', stuV], te: ['الأساتذة', teaV], cl: ['الأقسام والإعدادات', clsV], ab: ['الغيابات', absV], vi: ['الزيارات', visV], gr: ['النقاط', grV], al: ['التنبيهات', alV], cd: ['رموز ربط الأولياء', cdV], au: ['سجل العمليات', auditV] };
const ROLE_TABS = { admin: Object.keys(TABS), teacher: ['gr'] };
let navTok = 0;
// التبويب يُتحقق منه مقابل TABS ومقابل دور المستخدم، وأخطاء تحميل أي واجهة تُعالَج، وتُجمَّد الأزرار أثناء التحميل فلا تتداخل واجهتان
const go = async k => {
  if (!Object.hasOwn(TABS, k) || !ROLE_TABS[S.role]?.includes(k)) return;
  const t = ++navTok, nav = $('#nav');
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.k === k)); nav.inert = true;
  try { await TABS[k][1](); }
  catch (e) { if (t === navTok && !stale(e)) { msg(explain(e)); V.innerHTML = `<div class="card"><p class="err">تعذر تحميل هذه الصفحة: ${esc(explain(e))}</p></div>`; } }
  finally { if (t === navTok) nav.inert = false; }
};
const init = async force => {
  await loadCfg(force); $('#ttl').textContent = S.cfg.name; const m = safeUrl(S.cfg.map);
  $('#ft').innerHTML = m ? `<a href="${esc(m)}" target="_blank" rel="noopener">موقع المؤسسة على الخريطة</a>` : '';
};
hooks.init = init;

const K = new URLSearchParams(location.search).get('k');
if (K) { S.pendingCode = normCode(K); history.replaceState(null, '', location.pathname); }

if (!ready || initError) {
  V.innerHTML = `<div class="card"><h2>المنصة غير مربوطة بقاعدة البيانات</h2>${initError ? '<p class="err">إعدادات Firebase غير صالحة.</p>' : `<p>الحقول الناقصة في <b dir="ltr">js/config.js</b>: <b dir="ltr">${esc(cfgMissing.join(', '))}</b></p>`}<p>اتبعوا README. لا تعمل المنصة إذا فُتح الملف مباشرة من الهاتف، يجب نشرها على رابط (GitHub Pages).</p></div>`;
} else {
  const gate = makeGate(); let idle = null;
  // الخروج: إن فشل signOut (انتهاء جلسة/شبكة) نمسح الحالة المحلية للجلسة قسراً ونعيد تحميل الصفحة
  const logout = async () => {
    clearTimeout(idle);
    try { await signOut(auth); } catch { msg('تعذر الخروج الاعتيادي، تُمسح الجلسة محلياً'); }
    if (auth.currentUser) {
      gate.next(); resetState();
      try { sessionStorage.clear(); Object.keys(localStorage).filter(k => k.startsWith('firebase:')).forEach(k => localStorage.removeItem(k)); indexedDB.deleteDatabase('firebaseLocalStorageDb'); } catch { }
      location.reload();
    }
  };
  const arm = () => { clearTimeout(idle); idle = setTimeout(() => { msg('انتهت الجلسة لعدم النشاط'); logout(); }, 30 * 60e3); };
  ['click', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, () => S.role && arm(), { passive: true }));
  addEventListener('unhandledrejection', e => {          // انتهاء صلاحية الجلسة أثناء العمل
    if (stale(e.reason)) { e.preventDefault(); return; }   // تحميل من جلسة سابقة: يُتجاهل بصمت
    if (['unauthenticated', 'auth/user-token-expired', 'auth/id-token-expired', 'auth/user-disabled'].includes(e.reason?.code)) { e.preventDefault(); msg('انتهت الجلسة، سجّلوا الدخول من جديد'); logout(); }
    else if (e.reason?.code) { e.preventDefault(); msg(explain(e.reason)); }   // كل خطأ Firebase يظهر للمستخدم بدل الصمت
  });
  $('#auth').onclick = () => auth.currentUser ? logout() : authView();

  onAuthStateChanged(auth, async u => {
    const t = gate.next(), stale = () => gate.stale(t);      // تبديل الحساب: أي تحميل للحساب السابق يُهمل
    clearTimeout(idle); resetState(); navTok++;
    try {
      await init(); if (stale()) return;
      if (!u) { $('#auth').textContent = 'دخول'; return authView(); }
      $('#auth').textContent = 'خروج';
      const p = await getDoc(dc('users', u.uid)); if (stale()) return;
      const role = p.exists() ? p.data().role : '';
      if (role === 'revoked') { V.innerHTML = '<div class="card"><p class="err">أُلغيت صلاحيات هذا الحساب. راجعوا الإدارة.</p></div>'; return; }
      if (role !== 'admin' && role !== 'teacher') { S.uid = u.uid; return parentHome(); }
      const mine = {};
      if (role === 'teacher') (await all(query(col('assignments'), where('uid', '==', u.uid)))).forEach(x => mine[x.cls] = x.subjects || []);
      if (stale()) return;
      S.uid = u.uid; S.role = role; S.mine = mine; arm();
      const ks = ROLE_TABS[role];
      $('#nav').innerHTML = ks.map(k => `<button data-k="${k}">${TABS[k][0]}</button>`).join('');
      $('#nav').onclick = e => go(e.target.dataset.k);
      go(role === 'admin' && !S.cfgOk ? 'cl' : ks[0]);
    } catch (e) {
      if (!stale()) { msg(explain(e)); V.innerHTML = '<div class="card"><p class="err">تعذر تحميل الحساب. تحققوا من الاتصال ثم أعيدوا فتح الصفحة.</p></div>'; }
    }
  });
  window.__ok = true;
}
