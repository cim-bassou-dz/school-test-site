import { $, V, S, esc, n, avg, fx, q4, opt, msg, dc, getDoc, loadCls, stuOf, needCfg, batchWrite, audit, explain } from './core.js';

let ld = 0, saving = false;
export async function grV() {
  await loadCls(); if (!needCfg()) return;
  const tch = S.role === 'teacher', cl = tch ? S.cls.filter(c => S.mine[c.id]) : S.cls;
  if (!cl.length) { V.innerHTML = '<div class="card"><p>لا توجد أقسام مسندة إليكم. راجعوا الإدارة.</p></div>'; return; }
  V.innerHTML = `<div class="card"><div class="row"><select id="c">${opt(cl.map(c => [c.id, c.name]))}</select><select id="t">${opt(S.cfg.terms, S.term)}</select><select id="s"></select></div><p class="m">السنة الدراسية ${esc(S.year)}</p></div><div class="card wrap" id="tb"></div>`;
  let cur = null;
  const fillS = () => { const l = tch ? (S.mine[$('#c').value] || []) : S.cfg.subjects; $('#s').innerHTML = opt(l.map(s => [s, s])); };
  const load = async () => {
    const my = ++ld, c = $('#c').value, t = $('#t').value, s = $('#s').value; S.term = t; cur = null; $('#tb').innerHTML = '<p class="m">جارٍ التحميل…</p>';
    try {
      const L = await stuOf(c);
      if (!L.length || !s) return $('#tb').innerHTML = '<p class="m">لا يوجد تلاميذ في هذا القسم.</p>';
      // فشل قراءة تلميذ واحد لا يُسقط الجدول: يُعلَّم صفه ويُستثنى من الحفظ
      const G = await Promise.allSettled(L.map(x => getDoc(dc('students', x.id, 'grades', `${S.year}_${t}_${s}`))));
      if (my !== ld) return;
      cur = { c, t, s }; const failed = G.filter(g => g.status === 'rejected').length;
      $('#tb').innerHTML = `${failed ? `<p class="err">تعذر تحميل نقاط ${failed} تلميذ (الصفوف الحمراء)، لن تُحفظ حتى تُحدَّث الصفحة.</p>` : ''}<table><tr><th>التلميذ</th><th>فرض 1</th><th>فرض 2</th><th>اختبار</th><th>المعدل</th><th>ملاحظة</th></tr>${L.map((x, i) => {
        if (G[i].status === 'rejected') return `<tr class="bad" data-i="${x.id}" data-err="1"><td>${esc(x.last)} ${esc(x.first)}</td><td colspan="5">تعذر تحميل نقاطه</td></tr>`;
        const g = G[i].value.data() || {};
        return `<tr data-i="${x.id}"><td>${esc(x.last)} ${esc(x.first)}</td>${['d1', 'd2', 'ex'].map(k => `<td><input type="number" min="0" max="20" step="0.25" data-k="${k}" value="${g[k] ?? ''}"></td>`).join('')}<td class="av">${fx(avg(g))}</td><td><input class="o" maxlength="300" data-k="obs" value="${esc(g.obs)}"></td></tr>`;
      }).join('')}</table><button data-a="save">حفظ النقاط</button>`;
    } catch (e) { if (my === ld) $('#tb').innerHTML = `<p class="err">${esc(explain(e))}</p>`; }
  };
  fillS(); load();
  $('#c').onchange = () => { fillS(); load(); }; $('#t').onchange = load; $('#s').onchange = load;
  V.oninput = e => { const r = e.target.closest('tr[data-i]'); if (!r || r.dataset.err) return; const g = {}; r.querySelectorAll('[data-k]').forEach(x => g[x.dataset.k] = x.value); r.querySelector('.av').textContent = fx(avg(g)); };
  V.onclick = async e => {
    if (e.target.dataset.a !== 'save' || !cur || saving) return;
    const { c, t, s } = cur, rows = []; let bad = false;
    V.querySelectorAll('tr[data-i]:not([data-err])').forEach(r => {
      const g = { y: S.year, t, s, cls: c, by: S.uid, obs: r.querySelector('[data-k=obs]').value.trim().slice(0, 300) };
      ['d1', 'd2', 'ex'].forEach(k => { const v = n(r.querySelector(`[data-k=${k}]`).value); if (v != null && (v < 0 || v > 20 || !q4(v))) bad = true; g[k] = v; });
      rows.push({ sid: r.dataset.i, name: r.cells[0].textContent, g });
    });
    if (bad) return msg('النقاط بين 0 و20 ومن مضاعفات 0.25 فقط');
    saving = true; e.target.disabled = true;
    try {
      const r = await batchWrite(rows, (w, x) => w.set(dc('students', x.sid, 'grades', `${S.year}_${t}_${s}`), x.g));
      const okIds = new Set(r.saved.map(x => x.sid));
      V.querySelectorAll('tr[data-i]:not([data-err])').forEach(tr => { tr.classList.toggle('ok', okIds.has(tr.dataset.i)); tr.classList.toggle('bad', !okIds.has(tr.dataset.i)); });
      if (r.saved.length) await audit('grades.save', `${c}|${S.year}|${t}|${s}|${r.saved.length}/${r.total}`);
      if (r.error) msg(`حُفظ ${r.saved.length} من ${r.total}. لم يُحفظ (الصفوف الحمراء): ${r.failed.map(x => x.name).join('، ')}. ${explain(r.error)} — أعيدوا الحفظ.`);
      else msg('تم حفظ النقاط');
    } finally { saving = false; e.target.disabled = false; }
  };
}
