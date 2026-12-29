import { $, V, S, FIREBASE, esc, opt, msg, col, dc, all, query, where, db, writeBatch, setDoc, updateDoc, deleteDoc, getDocs, initializeApp, getAuth, createUserWithEmailAndPassword, signOut,
  gen, norm, normDate, okBirth, okBirthStaff, keyOf, parseRows, chunk, loadCls, cn, cOpts, stuOf, invalidate, explain, audit, getDoc, doc, serverTimestamp } from './core.js';

const XL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';   // الإصدار الحالي المدعوم
const loadXL = () => window.XLSX ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = XL; s.onload = ok; s.onerror = no; document.head.append(s); });

// إلغاء ربط الأولياء بتلميذ + حذف رموز الربط غير المستعملة له
export async function revokeLinks(sid) {
  const L = await all(query(col('links'), where('sid', '==', sid)));
  for (const l of L) {
    await deleteDoc(dc('links', l.id));
    const rest = await all(query(col('links'), where('uid', '==', l.uid), where('cls', '==', l.cls)));
    if (!rest.length) await deleteDoc(dc('pc', l.uid + '_' + l.cls));
  }
  await Promise.all((await all(query(col('linkCodes'), where('sid', '==', sid)))).filter(c => !c.used).map(c => deleteDoc(dc('linkCodes', c.id))));
  return L.length;
}

// حذف قابل للاستكمال: 1) علامة purging على وثيقة التلميذ (تسمح للقواعد بحذف سجلاته المؤرشفة)، 2) حذف السجلات، 3) الحذف الأخير.
// إذا انقطعت العملية تبقى العلامة ويظهر التلميذ بعبارة «حذف غير مكتمل» فيُستكمل بنفس الزر.
async function purge(id) {
  // تعديل G1 (الأصل كان: updateDoc({purging:true}) ثم audit لاحقاً): القواعد (purgeStart) لا تقبل العلامة إلا مع purgeAid
  // وسجل تدقيق «student.purge» لنفس التلميذ في الدفعة نفسها، فكان الحذف النهائي يُرفض. الاستكمال بعد انقطاع لا يكرّر السجل.
  const cur = await getDoc(dc('students', id));
  if (cur.exists() && !cur.data().purging) {
    const au = doc(col('audit')), w = writeBatch(db);
    w.set(au, { uid: S.uid, action: 'student.purge', detail: id, at: serverTimestamp() });
    w.update(dc('students', id), { purging: true, purgeAid: au.id }); await w.commit();
  }
  for (const sub of ['grades', 'absences']) {
    const ds = (await getDocs(col('students', id, sub))).docs;
    for (const part of chunk(ds, 400)) { const w = writeBatch(db); part.forEach(d => w.delete(d.ref)); await w.commit(); }
  }
  for (const d of (await getDocs(query(col('visits'), where('sid', '==', id)))).docs) await deleteDoc(d.ref);
  await revokeLinks(id);
  await deleteDoc(dc('students', id));
}

export async function stuV() {
  await loadCls();
  const c0 = S.cls.find(c => c.id === S.fc) ? S.fc : S.cls[0]?.id; S.fc = c0;
  if (!c0) { V.innerHTML = '<div class="card"><p>أنشئوا قسماً أولاً من تبويب «الأقسام والإعدادات».</p></div>'; return; }
  let L; try { L = await stuOf(c0); } catch (e) { V.innerHTML = `<div class="card"><p class="err">${esc(explain(e))}</p></div>`; return; }
  V.innerHTML = `<div class="card"><div class="row"><select id="fc">${cOpts(c0)}</select><b>${L.length} تلميذ</b><button class="y" data-a="rf">تحديث</button></div></div>
  <div class="card"><h3>إضافة تلميذ لهذا القسم</h3><div class="row"><input id="l" maxlength="60" placeholder="اللقب"><input id="f" maxlength="60" placeholder="الاسم"><input id="b" type="date"><button data-a="add">إضافة</button></div></div>
  <div class="card"><h3>استيراد قائمة (Excel أو CSV)</h3><p class="m">الأعمدة: اللقب، الاسم، تاريخ الميلاد، القسم (إن تُرك القسم فارغاً يُستعمل القسم المختار أعلاه). أسماء الأقسام يجب أن تكون موجودة مسبقاً، وإلا يُرفض الاستيراد كله. المكررون يُتجاهلون.</p><input type="file" id="xf" accept=".xlsx,.xls,.csv"><textarea id="imp" rows="4"></textarea><button data-a="imp">استيراد</button></div>
  <div class="card wrap"><table><tr><th>التلميذ</th><th>الميلاد</th><th></th></tr>${L.map(s => `<tr><td>${esc(s.last)} ${esc(s.first)}${s.purging ? ' <b class="err">(حذف غير مكتمل)</b>' : ''}</td><td>${esc(s.birth)}</td><td><button class="r" data-a="del" data-i="${s.id}">${s.purging ? 'استكمال الحذف' : 'حذف'}</button></td></tr>`).join('')}</table></div>`;
  $('#fc').onchange = e => { S.fc = e.target.value; stuV(); };
  $('#xf').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    if (!/\.(xlsx|xls|csv)$/i.test(f.name) || f.size > 5e6) return msg('ملف غير مقبول: xlsx أو xls أو csv بحجم أقل من 5 ميغابايت');
    try {
      await loadXL();
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true, sheetRows: 2001, cellFormula: false, cellHTML: false, bookVBA: false });
      const r = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, dateNF: 'yyyy-mm-dd', blankrows: false });
      $('#imp').value = r.map(x => x.join('\t')).join('\n'); msg('تم تحميل الملف، راجعوه ثم اضغطوا استيراد');
    } catch { msg('تعذرت قراءة الملف'); }
  };
  V.onclick = async e => {
    const b = e.target.closest('button'), a = b?.dataset.a; if (!a) return;
    try {
      if (a === 'rf') { invalidate(c0); return stuV(); }
      if (a === 'add') {
        const bd = $('#b').value, o = { last: $('#l').value.trim().slice(0, 60), first: $('#f').value.trim().slice(0, 60), birth: normDate(bd), cls: c0 };
        if (!o.last || !o.first) return msg('أدخلوا اللقب والاسم');
        if (bd && !okBirth(o.birth)) return msg('تاريخ الميلاد غير صالح');
        if (L.some(s => keyOf(s.last, s.first, s.birth, s.cls) === keyOf(o.last, o.first, o.birth, o.cls))) return msg('هذا التلميذ موجود من قبل في القسم');
        await setDoc(dc('students', gen()), o); invalidate(c0); msg('تمت الإضافة'); return stuV();
      }
      if (a === 'del' && confirm('سيُحذف التلميذ مع كل نقاطه وغياباته وزياراته وروابط أوليائه نهائياً. هل أنتم متأكدون؟')) {
        await purge(b.dataset.i); invalidate(c0);   // سجل التدقيق يُكتب داخل purge (دفعة البدء)
         msg('تم الحذف'); return stuV();
      }
      if (a === 'imp') {
        const lines = $('#imp').value.split('\n'); if (lines.length > 2001) return msg('الحد الأقصى 2000 سطر في كل استيراد');
        const { rows, bad, dup } = parseRows(lines.map(r => r.split(/\t|;|,/)));
        if (!rows.length) return msg('لا توجد أسطر صالحة');
        const ids = {}; S.cls.forEach(c => ids[norm(c.name)] = c.id);
        const unknown = new Set(), rs = [];
        rows.forEach(r => { const k = norm(r.cls), cid = k ? ids[k] : c0; cid ? rs.push({ ...r, cid }) : unknown.add(r.cls); });
        if (unknown.size) return msg('أقسام غير موجودة: ' + [...unknown].join('، ') + ' — أنشئوها أولاً أو صحّحوا الأسماء، ولم يُستورد شيء');
        const seen = new Set((await all('students')).map(s => keyOf(s.last, s.first, s.birth, s.cls)));   // قراءة واحدة عند الاستيراد فقط
        const fresh = rs.filter(r => !seen.has(keyOf(r.last, r.first, r.birth, r.cid))), skip = rs.length - fresh.length + dup, nb = fresh.filter(r => !r.birth).length;
        if (!fresh.length) return msg(`كل التلاميذ (${skip}) موجودون من قبل`);
        if (!confirm(`سيُضاف ${fresh.length} تلميذ، ويُتجاهل ${skip} مكرراً و${bad} سطراً غير صالح.${nb ? `\n${nb} منهم بلا تاريخ ميلاد: يُقاس تكرارهم داخل القسم فقط.` : ''}\nمتابعة؟`)) return;
        for (const part of chunk(fresh, 400)) { const w = writeBatch(db); part.forEach(r => w.set(dc('students', gen()), { last: r.last, first: r.first, birth: r.birth, cls: r.cid })); await w.commit(); }
        await audit('students.import', fresh.length); invalidate(); msg(`أُضيف ${fresh.length} تلميذ`); stuV();
      }
    } catch (x) { msg(explain(x)); }
  };
}

export async function teaV() {
  await loadCls();
  let T, A; try { T = await all(query(col('users'), where('role', '==', 'teacher'))); A = await all('assignments'); } catch (e) { V.innerHTML = `<div class="card"><p class="err">${esc(explain(e))}</p></div>`; return; }
  const tn = id => T.find(t => t.id === id)?.name || '؟';
  V.innerHTML = `<div class="card"><h3>إضافة أستاذ</h3><div class="row"><input id="n" maxlength="80" placeholder="الاسم الكامل"><input id="e" type="email" dir="ltr" placeholder="البريد الإلكتروني"><input id="p" dir="ltr" placeholder="كلمة سر (8 أحرف فأكثر)"><input id="b" type="date"><button data-a="add">إضافة</button></div></div>
  <div class="card"><h3>إسناد الأقسام والمواد</h3><p class="m">الأستاذ لا يرى ولا يعدّل إلا الأقسام والمواد المسندة إليه هنا.</p><div class="row"><select id="at">${opt(T.map(t => [t.id, t.name]))}</select><select id="ac">${cOpts()}</select></div><div class="row" id="sj">${S.cfg.subjects.map(s => `<label><input type="checkbox" value="${esc(s)}"> ${esc(s)}</label>`).join('')}</div><button data-a="asg">حفظ الإسناد</button></div>
  <div class="card wrap"><table><tr><th>الأستاذ</th><th>القسم</th><th>المواد</th><th></th></tr>${A.map(x => `<tr><td>${esc(tn(x.uid))}</td><td>${esc(cn(x.cls))}</td><td>${esc((x.subjects || []).join('، '))}</td><td><button class="r" data-a="da" data-i="${x.id}">إلغاء</button></td></tr>`).join('')}</table></div>
  <div class="card wrap"><table><tr><th>الأستاذ</th><th>الميلاد</th><th>البريد</th><th></th></tr>${T.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.birth)}</td><td dir="ltr">${esc(u.email)}</td><td><button class="r" data-a="del" data-i="${u.id}">إلغاء الصلاحية</button></td></tr>`).join('')}</table></div>`;
  const pre = () => { const x = A.find(y => y.id === $('#at').value + '_' + $('#ac').value); document.querySelectorAll('#sj input').forEach(i => i.checked = !!x?.subjects?.includes(i.value)); };
  pre(); $('#at').onchange = pre; $('#ac').onchange = pre;
  V.onclick = async e => {
    const b = e.target.closest('button'), a = b?.dataset.a; if (!a) return;
    try {
      if (a === 'da') { await deleteDoc(dc('assignments', b.dataset.i)); await audit('assignment.delete', b.dataset.i); return teaV(); }
      if (a === 'asg') {
        const uid = $('#at').value, cls = $('#ac').value, subjects = [...document.querySelectorAll('#sj input:checked')].map(i => i.value);
        if (!uid || !cls) return msg('اختاروا الأستاذ والقسم');
        subjects.length ? await setDoc(dc('assignments', uid + '_' + cls), { uid, cls, subjects }) : await deleteDoc(dc('assignments', uid + '_' + cls));
        await audit('assignment.save', `${uid}|${cls}|${subjects.join(',')}`); msg('تم حفظ الإسناد'); return teaV();
      }
      if (a === 'del' && confirm('إلغاء صلاحية هذا الأستاذ وإسناداته؟')) {
        await Promise.all(A.filter(x => x.uid === b.dataset.i).map(x => deleteDoc(dc('assignments', x.id)))); await deleteDoc(dc('users', b.dataset.i)); await audit('teacher.revoke', b.dataset.i);
        alert('تم إلغاء صلاحياته فوراً، فلا يستطيع قراءة أو كتابة أي بيانات.\nحساب الدخول نفسه يبقى في Firebase بلا صلاحيات. لحذفه نهائياً: Firebase Console ← Authentication ← Users ← حذف. (الحذف التلقائي يحتاج Cloud Functions على خطة مدفوعة، انظر README.)'); return teaV();
      }
      if (a === 'add') {
        const bd = $('#b').value, d = { role: 'teacher', name: $('#n').value.trim().slice(0, 80), email: $('#e').value.trim(), birth: normDate(bd) };
        if (!d.name || !d.email || $('#p').value.length < 8) return msg('أكملوا الاسم والبريد وكلمة سر من 8 أحرف');
        if (bd && !okBirthStaff(d.birth)) return msg('تاريخ الميلاد غير صالح');
        const a2 = getAuth(initializeApp(FIREBASE, 's' + Date.now())), r = await createUserWithEmailAndPassword(a2, d.email, $('#p').value);
        await signOut(a2); await setDoc(dc('users', r.user.uid), d); await audit('teacher.create', r.user.uid); msg('تم إنشاء حساب الأستاذ، أسندوا له الأقسام الآن'); teaV();
      }
    } catch (x) { msg(explain(x)); }
  };
}
