import { $, V, S, hooks, esc, opt, msg, col, dc, db, all, query, where, orderBy, limit, getDoc, setDoc, addDoc, updateDoc, deleteDoc, writeBatch, Timestamp, serverTimestamp,
  today, validDate, yearOk, yearTransitionOk, nextYear, classBlockers, safeUrl, J, loadCls, cn, cOpts, stuOf, stuPeek, sOpts, needCfg, invalidate, explain, audit, batchWrite, newLinkCode, sha256hex, fmtCode } from './core.js';
import { revokeLinks } from './people.js';

export async function clsV() {
  await loadCls();
  const cf = (await getDoc(dc('config/school'))).data() || {}, P = Object.fromEntries((await all('classPrivate')).map(x => [x.id, x.wa]));
  V.innerHTML = `<div class="card"><h3>المؤسسة والسنة الدراسية</h3><div class="row"><input id="sn" value="${esc(cf.name)}" placeholder="اسم المؤسسة"><input id="yr" dir="ltr" value="${esc(S.year)}" placeholder="2026-2027"><input id="mp" dir="ltr" value="${esc(cf.map)}" placeholder="رابط موقعها في Google Maps"><button data-a="cfg">حفظ</button></div><p class="m">السنوات السابقة تبقى للقراءة فقط. غيّروا السنة مرة واحدة في بداية كل موسم.</p></div>
  <div class="card"><h3>إضافة قسم</h3><div class="row"><input id="cn" placeholder="اسم القسم، مثل 1م1"><input id="cw" dir="ltr" placeholder="رابط مجموعة واتساب (اختياري)"><button data-a="add">إضافة</button></div></div>
  <div class="card wrap"><table><tr><th>القسم</th><th>مجموعة واتساب</th><th></th></tr>${S.cls.map(c => `<tr><td>${esc(c.name)}</td><td><input dir="ltr" data-w="${c.id}" value="${esc(P[c.id])}"></td><td><button data-a="sw" data-i="${c.id}">حفظ</button> <button class="y" data-a="tt" data-i="${c.id}">استعمال الزمن</button> <button class="r" data-a="del" data-i="${c.id}">حذف</button></td></tr>`).join('')}</table></div>`;
  V.onclick = async e => {
    const b = e.target.closest('button'), a = b?.dataset.a; if (!a) return; const i = b.dataset.i;
    if (a === 'cfg') {
      const y = $('#yr').value.trim(), map = safeUrl($('#mp').value);
      if (!yearOk(y)) return msg('السنة الدراسية سنتان متتاليتان، مثل 2026-2027');
      if ($('#mp').value.trim() && !map) return msg('رابط الخريطة يجب أن يبدأ بـ https://');
      if (S.cfgOk && !yearTransitionOk(S.year, y)) return msg(`السنة الحالية ${S.year}: يُسمح بالبقاء عليها أو الانتقال إلى ${nextYear(S.year)} فقط. السنوات المؤرشفة للقراءة فقط`);
      if (S.cfgOk && y !== S.year && prompt(`تغيير السنة من ${S.year} إلى ${y} نهائي ولا رجعة فيه، وتصبح بيانات ${S.year} للقراءة فقط.\nاكتبوا السنة الجديدة للتأكيد:`) !== y) return msg('أُلغي تغيير السنة');
      try { await setDoc(dc('config/school'), { name: $('#sn').value.trim().slice(0, 80), map, year: y }); if (y !== S.year) await audit('year.change', `${S.year}->${y}`); await hooks.init(true); invalidate(); msg('تم الحفظ'); } catch (e) { msg(explain(e)); }
    }
    if (a === 'add') {
      const x = $('#cn').value.trim().slice(0, 40); if (!x) return;
      const r = await addDoc(col('classes'), { name: x, tt: {} }), w = safeUrl($('#cw').value); if (w) await setDoc(dc('classPrivate', r.id), { wa: w }); clsV();
    }
    if (a === 'sw') { const w = safeUrl(V.querySelector(`[data-w="${i}"]`).value); w ? await setDoc(dc('classPrivate', i), { wa: w }) : await deleteDoc(dc('classPrivate', i)); msg(w ? 'تم الحفظ' : 'أُزيل الرابط (أو هو غير صالح: يجب https://)'); }
    if (a === 'del') {
      try {
        const cnt = {
          students: (await stuOf(i, true)).length,
          assignments: (await all(query(col('assignments'), where('cls', '==', i)))).length,
          alerts: (await all(query(col('alerts'), where('cls', '==', i)))).length,
          links: (await all(query(col('links'), where('cls', '==', i)))).length,
          linkCodes: (await all(query(col('linkCodes'), where('cls', '==', i)))).length };
        const bl = classBlockers(cnt);
        if (bl.length) return msg('لا يمكن حذف القسم: مرتبط بـ ' + bl.join('، ') + '. أزيلوا الارتباطات أولاً');
        if (confirm('حذف القسم؟')) { await deleteDoc(dc('classes', i)); await deleteDoc(dc('classPrivate', i)); await audit('class.delete', i); clsV(); }
      } catch (x) { msg(explain(x)); }
    }
    if (a === 'tt') ttEd(i);
  };
}
function ttEd(id) {
  const c = S.cls.find(x => x.id === id), tt = c.tt || {}, { days, slots } = S.cfg;
  V.innerHTML = `<div class="card"><h3>استعمال زمن القسم ${esc(c.name)}</h3><div class="wrap"><table><tr><th></th>${days.map(d => `<th>${esc(d)}</th>`).join('')}</tr>${[...Array(slots)].map((_, s) => `<tr><th>${s + 1}</th>${days.map((_, d) => `<td><input class="o" maxlength="40" data-k="${d}_${s}" value="${esc(tt[d + '_' + s])}"></td>`).join('')}</tr>`).join('')}</table></div><div class="row"><button data-a="s">حفظ</button><button class="y" data-a="b">رجوع</button></div></div>`;
  V.onclick = async e => {
    const a = e.target.dataset.a; if (a === 'b') clsV();
    if (a === 's') { const o = {}; V.querySelectorAll('[data-k]').forEach(x => x.value.trim() && (o[x.dataset.k] = x.value.trim())); try { await updateDoc(dc('classes', id), { tt: o }); c.tt = o; msg('تم حفظ استعمال الزمن'); } catch (x) { msg(explain(x)); } }
  };
}

export async function absV() {
  await loadCls(); if (!needCfg()) return;
  const T = await all(query(col('users'), where('role', '==', 'teacher'))), TA = (await all(query(col('tabsences'), where('y', '==', S.year)))).sort((a, b) => b.date.localeCompare(a.date));
  const cnt = {}; TA.forEach(x => cnt[x.name] = (cnt[x.name] || 0) + 1);
  V.innerHTML = `<div class="card"><h3>غياب تلميذ</h3><div class="row"><select id="c">${cOpts(S.fc)}</select><select id="s"></select><input id="d" type="date" value="${today()}"><select id="j"><option value="">غير مبرر</option><option value="1">مبرر</option></select><input id="nt" maxlength="200" placeholder="ملاحظة"><button data-a="sa">تسجيل</button></div><div id="sl"></div></div>
  <div class="card"><h3>غياب أستاذ</h3><div class="row"><select id="t">${opt(T.map(u => [u.id, u.name]))}</select><input id="td" type="date" value="${today()}"><select id="tj"><option value="">غير مبرر</option><option value="1">مبرر</option></select><input id="tn" maxlength="200" placeholder="ملاحظة"><button data-a="ta">تسجيل</button></div>
  <p class="m">عدد الغيابات هذه السنة: ${Object.entries(cnt).map(([k, v]) => `${esc(k)} (${v})`).join('، ') || 'لا شيء'}</p>
  <div class="wrap"><table><tr><th>الأستاذ</th><th>التاريخ</th><th>الحالة</th><th>ملاحظة</th><th></th></tr>${TA.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.date)}</td><td>${J(x.j)}</td><td>${esc(x.note)}</td><td><button class="r" data-a="td" data-i="${x.id}">حذف</button></td></tr>`).join('')}</table></div></div>`;
  const ls = async () => {
    S.fc = $('#c').value; const L = await stuOf($('#c').value); $('#s').innerHTML = sOpts(L); const id = $('#s').value; if (!id) return $('#sl').innerHTML = '';
    const R = (await all(query(col('students', id, 'absences'), where('y', '==', S.year)))).sort((a, b) => b.date.localeCompare(a.date));
    $('#sl').innerHTML = `<p class="m">عدد الغيابات هذه السنة: ${R.length} (غير مبررة: ${R.filter(x => !x.j).length})</p><table><tr><th>التاريخ</th><th>الحالة</th><th>ملاحظة</th><th></th></tr>${R.map(x => `<tr><td>${esc(x.date)}</td><td>${J(x.j)}</td><td>${esc(x.note)}</td><td><button class="r" data-a="sd" data-i="${x.id}">حذف</button></td></tr>`).join('')}</table>`;
  };
  if ($('#c').value) ls(); $('#c').onchange = ls; $('#s').onchange = ls;
  V.onclick = async e => {
    const b = e.target.closest('button'), a = b?.dataset.a; if (!a) return;
    if (a === 'sa') { if (!$('#s').value) return msg('اختاروا التلميذ'); if (!validDate($('#d').value)) return msg('تاريخ غير صالح'); await addDoc(col('students', $('#s').value, 'absences'), { y: S.year, date: $('#d').value, j: !!$('#j').value, note: $('#nt').value.trim().slice(0, 200) }); ls(); }
    if (a === 'sd') { await deleteDoc(dc('students', $('#s').value, 'absences', b.dataset.i)); ls(); }
    if (a === 'ta') { const u = T.find(x => x.id === $('#t').value); if (!u) return; if (!validDate($('#td').value)) return msg('تاريخ غير صالح'); await addDoc(col('tabsences'), { y: S.year, uid: u.id, name: u.name, date: $('#td').value, j: !!$('#tj').value, note: $('#tn').value.trim().slice(0, 200) }); absV(); }
    if (a === 'td') { await deleteDoc(dc('tabsences', b.dataset.i)); absV(); }
  };
}

export async function visV() {
  await loadCls(); if (!needCfg()) return;
  const L = (await all(query(col('visits'), where('y', '==', S.year)))).sort((a, b) => b.date.localeCompare(a.date));
  V.innerHTML = `<div class="card"><h3>تسجيل زيارة ولي</h3><div class="row"><select id="c">${cOpts(S.fc)}</select><select id="s"></select><input id="p" maxlength="80" placeholder="اسم الولي"><input id="d" type="date" value="${today()}"><input id="r" maxlength="200" placeholder="سبب الزيارة"><button data-a="add">تسجيل</button></div></div>
  <div class="card wrap"><table><tr><th>التلميذ</th><th>الولي</th><th>التاريخ</th><th>السبب</th><th></th></tr>${L.map(x => `<tr><td>${esc(x.sname)}</td><td>${esc(x.parent)}</td><td>${esc(x.date)}</td><td>${esc(x.reason)}</td><td><button class="r" data-a="del" data-i="${x.id}">حذف</button></td></tr>`).join('')}</table></div>`;
  const f = async () => { S.fc = $('#c').value; if (S.fc) $('#s').innerHTML = sOpts(await stuOf(S.fc)); }; f(); $('#c').onchange = f;
  V.onclick = async e => {
    const b = e.target.closest('button'), a = b?.dataset.a; if (!a) return;
    if (a === 'add') { const s = (stuPeek($('#c').value) || []).find(x => x.id === $('#s').value); if (!s) return msg('اختاروا التلميذ'); if (!validDate($('#d').value)) return msg('تاريخ غير صالح'); await addDoc(col('visits'), { y: S.year, sid: s.id, sname: s.last + ' ' + s.first, parent: $('#p').value.trim().slice(0, 80), date: $('#d').value, reason: $('#r').value.trim().slice(0, 200) }); visV(); }
    if (a === 'del') { await deleteDoc(dc('visits', b.dataset.i)); visV(); }
  };
}

export async function alV() {
  await loadCls(); if (!needCfg()) return;
  const L = (await all(query(col('alerts'), where('y', '==', S.year)))).sort((a, b) => b.ts - a.ts).slice(0, 20);
  V.innerHTML = `<div class="card"><h3>تنبيه جديد للأولياء</h3><p class="m">اكتبوا تنبيهاً عاماً للقسم بدون ذكر أسماء تلاميذ، فالتنبيهات مرئية لأولياء القسم.</p><div class="row"><select id="c">${cOpts()}</select><select id="k">${opt(['غياب أستاذ', 'تعويض حصة', 'خروج التلاميذ', 'إعلام'].map(x => [x, x]))}</select></div><textarea id="x" rows="2" maxlength="400" placeholder="مثال: أستاذ الإنجليزية غائب اليوم، عُوّضت الحصة بالرياضيات"></textarea><button data-a="add">نشر التنبيه</button></div>
  <div class="card">${L.map(a => `<div class="al"><small>${esc(a.date)} — ${esc(cn(a.cls))}</small>${esc(a.text)}<div class="row np"><button data-a="wa" data-i="${a.id}">نسخ وفتح مجموعة القسم</button><button class="y" data-a="wm" data-i="${a.id}">إرسال برسالة واتساب</button><button class="r" data-a="del" data-i="${a.id}">حذف</button></div></div>`).join('') || '<p class="m">لا توجد تنبيهات.</p>'}</div>`;
  const T = a => `📢 ${S.cfg.name}\nقسم ${cn(a.cls)} — ${a.date}\n${a.text}`;
  V.onclick = async e => {
    const b = e.target.closest('button'), a = b?.dataset.a; if (!a) return; const x = L.find(y => y.id === b.dataset.i);
    if (a === 'add') { const t = $('#x').value.trim(); if (!t || !$('#c').value) return msg('اختاروا القسم واكتبوا التنبيه'); await addDoc(col('alerts'), { y: S.year, cls: $('#c').value, text: ($('#k').value + ': ' + t).slice(0, 500), date: today(), ts: Date.now() }); alV(); }
    if (a === 'del') { await deleteDoc(dc('alerts', x.id)); alV(); }
    if (a === 'wm') open('https://wa.me/?text=' + encodeURIComponent(T(x)));
    if (a === 'wa') { await navigator.clipboard?.writeText(T(x)); const w = (await getDoc(dc('classPrivate', x.cls))).data()?.wa; w ? (msg('تم نسخ النص، الصقوه في المجموعة'), open(w)) : msg('لم يُضف رابط مجموعة لهذا القسم'); }
  };
}

export async function cdV() {
  await loadCls(); if (!needCfg()) return;
  V.innerHTML = `<div class="card np"><h3>رموز ربط الأولياء</h3><p class="m">كل رمز: 16 حرفاً عشوائياً، يُستعمل مرة واحدة، صالح 30 يوماً. لا يُحفظ الرمز نفسه في قاعدة البيانات (بصمته فقط) لذلك <b>يظهر مرة واحدة الآن فقط، اطبعوه قبل مغادرة الصفحة</b>.</p><div class="row"><select id="c">${cOpts(S.fc)}</select><select id="s"></select></div><div class="row"><button data-a="one">رمز جديد لهذا التلميذ</button><button data-a="all">رموز لكل تلاميذ القسم</button><button class="r" data-a="rev">إلغاء ربط أولياء هذا التلميذ</button><button class="y" data-a="pr">طباعة</button></div></div><div class="cards" id="cs"></div>`;
  const f = async () => { S.fc = $('#c').value; if (S.fc) $('#s').innerHTML = sOpts(await stuOf(S.fc)); }; f(); $('#c').onchange = f;
  const issue = async list => {
    const exp = Timestamp.fromMillis(Date.now() + 30 * 864e5), made = [];
    for (const s of list) { const code = newLinkCode(); made.push({ s, code, h: await sha256hex(code) }); }
    const r = await batchWrite(made, (w, m) => w.set(dc('linkCodes', m.h), { sid: m.s.id, cls: m.s.cls, exp, used: false, by: S.uid, at: serverTimestamp() }), 400), ok = r.saved;
    if (ok.length) await audit('linkcodes.issue', `${S.fc}|${ok.length}/${made.length}`);
    if (r.failed.length) msg(`أُصدر ${ok.length} رمزاً فقط من ${made.length}. لم يُصدر لـ: ${r.failed.map(m => m.s.last + ' ' + m.s.first).join('، ')} — أعيدوا الإصدار لهم`);   // لا تُعرض إلا الرموز المحفوظة فعلاً
    $('#cs').innerHTML = ok.map(m => `<div class="bc"><div>${esc(S.cfg.name)}</div><h3>${esc(m.s.last)} ${esc(m.s.first)}</h3><div class="m">${esc(cn(m.s.cls))}</div><div>رمز الربط: <b dir="ltr">${fmtCode(m.code)}</b></div><small dir="ltr">${esc(location.origin + location.pathname)}?k=${m.code}</small></div>`).join('');
  };
  V.onclick = async e => {
    const b = e.target.closest('button'), a = b?.dataset.a; if (!a) return;
    try {
      const L = await stuOf($('#c').value), one = L.find(x => x.id === $('#s').value);
      if (a === 'pr') return print();
      if (a === 'one') { if (!one) return msg('اختاروا التلميذ'); await issue([one]); }
      if (a === 'all' && L.length && confirm(`إصدار ${L.length} رمزاً جديداً؟ (الرموز القديمة غير المستعملة تبقى صالحة حتى تنتهي أو تُلغى)`)) await issue(L);
      if (a === 'rev' && one && confirm('إلغاء ربط كل أولياء هذا التلميذ وحذف رموزه غير المستعملة؟')) { const k = await revokeLinks(one.id); await audit('links.revoke', one.id); msg(`أُلغي ربط ${k} ولي`); }
    } catch (x) { msg(explain(x)); }
  };
}

export async function auditV() {
  let L; try { L = await all(query(col('audit'), orderBy('at', 'desc'), limit(100))); } catch (e) { V.innerHTML = `<div class="card"><p class="err">${esc(explain(e))}</p></div>`; return; }
  V.innerHTML = `<div class="card wrap"><h3>آخر 100 عملية (توقيت الخادم)</h3><table><tr><th>الوقت</th><th>العملية</th><th>التفاصيل</th><th>المنفّذ</th></tr>${L.map(x => `<tr><td dir="ltr">${esc(x.at?.toDate?.().toLocaleString('fr-DZ', { timeZone: 'Africa/Algiers' }) || '')}</td><td dir="ltr">${esc(x.action)}</td><td dir="ltr">${esc(x.detail)}</td><td dir="ltr">${esc(x.uid)}</td></tr>`).join('')}</table></div>`;
}
