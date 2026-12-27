import { FIREBASE, DEFAULTS } from './config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, collection, doc, getDoc, getDocs, query, where, writeBatch, addDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { esc, schoolYear, runChunks, makeStuCache, freshSession } from './util.js';
export * from './util.js';
export * from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
export * from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
export { initializeApp, FIREBASE };

// التحقق من إعدادات Firebase: كل الحقول الأربعة مطلوبة
export const cfgMissing = ['apiKey', 'authDomain', 'projectId', 'appId'].filter(k => !String(FIREBASE[k] || '').trim());
export const ready = cfgMissing.length === 0;
let app = null, auth = null, db = null, initError = null;
if (ready) { try { app = initializeApp(FIREBASE); auth = getAuth(app); db = getFirestore(app); } catch (e) { initError = e; } }
export { app, auth, db, initError };

export const $ = s => document.querySelector(s);
export const V = $('#v');
export const col = (...p) => collection(db, ...p.join('/').split('/'));
export const dc = (...p) => doc(db, ...p.join('/').split('/'));
// معرّف الوثيقة يأتي أخيراً حتى لا يستبدله حقل اسمه id داخل البيانات
// جيل الجلسة: يزداد عند كل تصفير للحالة (خروج/تبديل حساب). أي تحميل بدأ في جلسة سابقة ينتهي بخطأ stale
// فلا يكتب واجهة الحساب القديم فوق واجهة الحساب الجديد.
export const ep = { n: 0 };
export const stale = e => e?.stale === true;
export const fresh = async p => { const n = ep.n, r = await p; if (n !== ep.n) throw Object.assign(new Error('stale'), { stale: true }); return r; };
export const all = async q => (await fresh(getDocs(typeof q === 'string' ? col(q) : q))).docs.map(d => ({ ...d.data(), id: d.id }));
export const msg = t => { $('#m').textContent = t; clearTimeout(msg.t); msg.t = setTimeout(() => $('#m').textContent = '', 5000); };
export const opt = (a, s) => a.map(([v, t]) => `<option value="${esc(v)}"${v == s ? ' selected' : ''}>${esc(t)}</option>`).join('');
export const J = j => j ? 'مبررة' : 'غير مبررة';
const NET = 'تعذر الاتصال بالإنترنت، أعيدوا المحاولة', BAD = 'البريد الإلكتروني أو كلمة السر غير صحيحة';
export const explain = e => ({
  'permission-denied': 'ليست لديكم صلاحية لهذه العملية', unavailable: NET, 'network-request-failed': NET, 'deadline-exceeded': NET,
  'resource-exhausted': 'تم تجاوز الحصة المجانية اليومية، حاولوا غداً', 'failed-precondition': 'العملية غير ممكنة حالياً',
  unauthenticated: 'انتهت الجلسة، سجّلوا الدخول من جديد', 'auth/user-token-expired': 'انتهت الجلسة، سجّلوا الدخول من جديد', 'auth/invalid-credential': BAD, 'auth/wrong-password': BAD, 'auth/user-not-found': BAD, 'auth/invalid-email': 'البريد الإلكتروني غير صالح',
  'auth/too-many-requests': 'محاولات كثيرة، انتظروا قليلاً ثم أعيدوا', 'auth/email-already-in-use': 'هذا البريد مستعمل من قبل', 'auth/weak-password': 'كلمة السر ضعيفة (8 أحرف فأكثر)',
}[e?.code] || 'حدث خطأ غير متوقع');

export const S = { cfg: { ...DEFAULTS }, cfgOk: false, cls: [], mine: {}, year: schoolYear(), term: '1', role: null, uid: null, fc: null, pendingCode: '', fails: 0, lockUntil: 0 };
export const hooks = {};
// مسح كل بيانات المستخدم السابق (عند الدخول والخروج)
let cfgP = null;
const stuCache = makeStuCache(async c => (await all(query(col('students'), where('cls', '==', c))))
  .sort((a, b) => (a.last + a.first).localeCompare(b.last + b.first, 'ar')));
export const resetState = () => { ep.n++; Object.assign(S, freshSession()); stuCache.reset(); cfgP = null; V.onclick = V.oninput = V.onchange = null; V.innerHTML = ''; $('#nav').innerHTML = ''; };
export const invalidate = c => stuCache.drop(c);
export const stuPeek = c => stuCache.peek(c);
// وثيقة الإعدادات تُجلب مرة واحدة لكل جلسة (force فقط بعد حفظ الإعدادات). الفشل لا يُخزَّن.
export const loadCfg = (force = false) => {
  if (force || !cfgP) cfgP = getDoc(dc('config/school')).then(s => {
    const d = s.exists() ? s.data() : {};
    S.cfg = { ...DEFAULTS, ...d }; S.cfgOk = !!d.year; S.year = d.year || schoolYear();
  }).catch(e => { cfgP = null; throw e; });
  return cfgP;
};
export const loadCls = async () => S.cls = (await all('classes')).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
export const cn = id => S.cls.find(c => c.id === id)?.name || '';
export const cOpts = s => opt(S.cls.map(c => [c.id, c.name]), s);
export const stuOf = (c, force) => fresh(stuCache.get(c, force));
export const sOpts = l => opt(l.map(s => [s.id, s.last + ' ' + s.first]));
export const needCfg = () => S.cfgOk || (msg('احفظوا اسم المؤسسة والسنة الدراسية أولاً (تبويب الأقسام والإعدادات)'), false);
// كتابة على دفعات. الحد 12 وليس 400 لأن قواعد Firestore تسمح بـ20 قراءة وثائق فقط لكل دفعة (كل تلميذ = قراءة تحقق).
// تُعيد {saved, failed, error, total}: كل دفعة ذرّية، وأول فشل يوقف الباقي، فيعرف المستدعي بالضبط ما حُفظ وما بقي.
export const batchWrite = (items, fn, size = 12) => runChunks(items, size, part => { const w = writeBatch(db); part.forEach(i => fn(w, i)); return w.commit(); });
// سجل التدقيق: التوقيت من الخادم (serverTimestamp) وتفرضه القواعد. لا يوقف العملية إن فشل التسجيل لكنه يُنبّه.
export const audit = (action, detail) => addDoc(col('audit'), { uid: S.uid, action, detail: String(detail).slice(0, 300), at: serverTimestamp() }).catch(() => msg('تنبيه: تعذر تسجيل العملية في سجل التدقيق'));
