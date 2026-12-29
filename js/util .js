// دوال نقية بدون اعتماد على Firebase أو المتصفح، لذلك يمكن اختبارها بـ node.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const n = v => (v === '' || v == null || !isFinite(+v)) ? null : +v;
export const avg = g => {
  const d = [n(g.d1), n(g.d2)].filter(x => x != null), e = n(g.ex);
  const m = d.length ? d.reduce((a, b) => a + b) / d.length : null;
  return m == null ? e : e == null ? m : (m + 2 * e) / 3;
};
export const fx = v => v == null ? '—' : (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, '');
export const q4 = v => Math.abs(v * 4 - Math.round(v * 4)) < 1e-9;                 // مضاعفات 0.25
const algiers = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(d);
export const today = (d = new Date()) => algiers(d);
export const schoolYear = (d = new Date()) => { const [y, m] = algiers(d).split('-').map(Number); return m >= 9 ? `${y}-${y + 1}` : `${y - 1}-${y}`; };
// توليد عشوائي بدون انحياز modulo: نرفض البايتات >= 248 (31×8) فيتساوى احتمال الحروف الـ31
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const rand = (len = 10) => { const out = []; while (out.length < len) for (const x of crypto.getRandomValues(new Uint8Array(Math.min(len * 2, 1024)))) if (x < 248 && out.length < len) out.push(ALPHA[x % 31]); return out.join(''); };
export const gen = () => rand(10);                                              // معرّف وثيقة (ليس سراً)
export const newLinkCode = () => rand(16);                                      // رمز ربط ≈ 79 بت
export const normCode = s => String(s || '').toUpperCase().replace(/[\s-]/g, '');
export const fmtCode = c => (c.match(/.{1,4}/g) || []).join('-');
export const sha256hex = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const latin = s => String(s ?? '').replace(/[٠-٩]/g, c => c.charCodeAt(0) - 1632).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 1776);
export const norm = s => latin(s).normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim().toLowerCase();
export const validDate = s => {                                                // تحقق حقيقي: يرفض 31/02 ويقبل 29/02 في السنة الكبيسة فقط
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); if (!m) return false;
  const [y, mo, d] = [+m[1], +m[2], +m[3]], t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
};
export const normDate = s => {
  s = latin(s).trim(); let m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/), r = '';
  if (m) r = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  else if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/))) r = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return validDate(r) ? r : '';
};
export const okBirth = b => validDate(b) && b >= '1990-01-01' && b <= today();
// تاريخ ميلاد الأستاذ/الموظف: يُقبل منذ 1940 (القاعدة 1990 خاصة بالتلاميذ)
export const okBirthStaff = b => validDate(b) && b >= '1940-01-01' && b <= today();
// بدون تاريخ ميلاد: التكرار يُقاس داخل القسم فقط (scope) لأن تشابه الاسمين بين قسمين وارد
export const keyOf = (l, f, b, scope = '') => b ? [norm(l), norm(f), b].join('|') : [norm(l), norm(f), '', scope].join('|');
export const safeUrl = u => { try { const x = new URL(String(u).trim()); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };
export const chunk = (a, k) => { const o = []; for (let i = 0; i < a.length; i += k) o.push(a.slice(i, i + k)); return o; };
// rows: أسطر [اللقب، الاسم، تاريخ الميلاد، القسم]
export const parseRows = rows => {
  const out = [], seen = new Set(); let bad = 0, dup = 0, first = true;
  for (const r of rows) {
    const c = r.map(x => String(x ?? '').trim());
    if (!c[0] && !c[1]) continue;
    if (first) { first = false; if (c[2] && !/\d/.test(latin(c[2]))) continue; }
    const o = { last: c[0].slice(0, 60), first: c[1].slice(0, 60), birth: normDate(c[2]), cls: (c[3] || '').slice(0, 40) };
    if (!o.last || !o.first || (c[2] && !okBirth(o.birth))) { bad++; continue; }
    const k = keyOf(o.last, o.first, o.birth, norm(o.cls)); if (seen.has(k)) { dup++; continue; } seen.add(k); out.push(o);
  }
  return { rows: out, bad, dup };
};

// ---- سياسات ومنطق صافٍ (مُختبَر بـ node) ----
export const yearOk = y => typeof y === 'string' && /^20\d\d-20\d\d$/.test(y) && +y.slice(5) === +y.slice(0, 4) + 1;
export const nextYear = y => `${+y.slice(0, 4) + 1}-${+y.slice(5) + 1}`;
export const yearTransitionOk = (oldY, newY) => yearOk(newY) && (!oldY || newY === oldY || newY === nextYear(oldY));   // بقاء أو السنة التالية فقط
export const classBlockers = c => [['students', 'تلاميذ'], ['assignments', 'إسنادات أساتذة'], ['alerts', 'تنبيهات'], ['links', 'أولياء مرتبطون'], ['linkCodes', 'رموز ربط']]
  .filter(([k]) => c[k] > 0).map(([k, l]) => `${c[k]} ${l}`);
export const makeGate = () => { let t = 0; return { next: () => ++t, stale: x => x !== t }; };   // يلغي نتائج التحميل القديمة
// ذاكرة تلاميذ كل قسم: reset() تُبطل أيضاً أي جلب بدأ قبلها فلا يُخزَّن بعد تبديل الحساب
export const makeStuCache = fetcher => {
  let m = {}, gen = 0;
  return {
    get: async (c, force) => { if (!force && m[c]) return m[c]; const g = gen, v = await fetcher(c); if (g === gen) m[c] = v; return v; },
    peek: c => m[c], drop: c => { c ? delete m[c] : m = {}; }, reset: () => { m = {}; gen++; },
  };
};
// pendingCode لا يُمسح هنا: هو رمز بطاقة الولي القادم من الرابط قبل أول تحميل للحساب
export const freshSession = () => ({ cls: [], mine: {}, role: null, uid: null, fc: null, fails: 0, lockUntil: 0 });
// تنفيذ على دفعات مع تقرير جزئي: أول فشل يوقف الباقي، ويُعاد ما حُفظ وما لم يُحفظ
export const runChunks = async (items, size, commit) => {
  const saved = [], failed = []; let error = null;
  for (const part of chunk(items, size)) {
    if (error) { failed.push(...part); continue; }
    try { await commit(part); saved.push(...part); } catch (e) { error = e; failed.push(...part); }
  }
  return { saved, failed, error, total: items.length };
};
