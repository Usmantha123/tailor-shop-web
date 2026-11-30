/* =====================================================================
   TS Brand Tailor — single-page, offline-first app
   - All data is kept in the browser (IndexedDB), so it works offline.
   - When internet is available it syncs with the server (/api/sync → Firestore).
   ===================================================================== */
'use strict';

const SHOP = window.SHOP_NAME || 'TS Brand Tailor';

/* ---------------- Field definitions (one place for form, slip & WhatsApp) ---------------- */
const SHIRT = [
    ['shirt_length', 'لمبائی'], ['sleeve', 'آستین'], ['shoulder', 'تیرا'],
    ['collar_size', 'کالر سائز'], ['chest', 'چھاتی'], ['armpit', 'بغل'], ['daaman', 'دامن'],
];
const SHALWAR = [
    ['shalwar_length', 'لمبائی'], ['paancha', 'پانچہ'], ['asan', 'آسن'],
    ['shalwar_gheer', 'شلوار گھیر'], ['chaak', 'چاک'],
];
const DESIGN = [
    ['patti', 'پٹی', ['سادہ پٹی', 'بٹن پٹی', 'زپ پٹی', 'بین پٹی', 'گول پٹی']],
    ['patti_size', 'پٹی سائز', ['1', '1.25', '1.5', '1.75', '2']],
    ['patti_length', 'پٹی لمبائی', ['11', '12', '13', '14', '15', '16']],
    ['paancha_patti', 'پانچہ پٹی', ['سادہ', 'سلائی والی', 'بٹن والی']],
    ['stitching', 'سلائی', ['سنگل سلائی', 'ڈبل سلائی', 'ٹرپل سلائی']],
    ['extra_1', 'اضافی نمبر 1', ['پیالہ شلوار', 'سادہ شلوار', 'ٹراؤزر', 'دھوتی شلوار']],
    ['extra_2', 'اضافی نمبر 2', []],
    ['cuff_type', 'کف', ['کف گول', 'کف چورس', 'کف کونا', 'سادہ بازو']],
    ['cuff_size', 'کف سائز', ['7', '8', '9', '10']],
    ['collar_nok', 'کالر نوک', ['کالر 1', 'کالر 2', 'کالر 3', 'بین']],
    ['moora', 'موڑہ', []],
];
const CHECKS_B = [
    ['front_pocket', 'سامنے پاکٹ'], ['side_pocket_1', 'سائیڈ پاکٹ 1'], ['side_pocket_2', 'سائیڈ پاکٹ 2'],
    ['shalwar_pocket', 'شلوار پاکٹ'], ['front_pocket_kaaj', 'سامنے پاکٹ کاج'], ['cuff_1_kaaj', 'کف ایک کاج'],
    ['cuff_2_kaaj', 'کف دو کاج'], ['stud_kaaj', 'سٹڈ کاج'],
];
const CHECKS_A = [
    ['baghair_plate', 'بغیر پلیٹ'], ['baghair_label', 'بغیر لیبل'], ['chaak_patti_button', 'چاک پٹی بٹن'],
    ['chamak_taar', 'چمک تار'], ['steel_button', 'سٹیل بٹن'],
];
const TEXT_KEYS = [...SHIRT, ...SHALWAR, ...DESIGN].map(f => f[0]);
const CHECK_KEYS = [...CHECKS_A, ...CHECKS_B].map(f => f[0]);
const MONEY_KEYS = ['suit_count', 'cloth_amount', 'stitching_amount', 'advance'];
const DONE = ['ترسیل شدہ', 'Delivered'];

/* ---------------- Small helpers ---------------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return isFinite(n) ? n : 0; };
const money = v => Math.round(num(v)).toLocaleString('en-US');
const today = () => new Date().toLocaleDateString('en-CA');            // YYYY-MM-DD (local)
const fmtDate = d => (d && /^\d{4}-\d{2}-\d{2}/.test(d)) ? d.slice(8, 10) + '-' + d.slice(5, 7) + '-' + d.slice(0, 4) : (d || '');
const digits = s => String(s || '').replace(/\D/g, '');
const numPart = s => { const m = String(s || '').match(/\d+/); return m ? parseInt(m[0], 10) : 0; };
const isTrue = v => v === true || v === 'true' || v === '1' || v === 1;
function uid() {
    const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const r = new Uint8Array(20); crypto.getRandomValues(r);
    return Array.from(r, b => a[b % a.length]).join('');
}
let toastTimer;
function toast(msg, bad = false) {
    const t = $('toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = 'toast', 2500);
}

/* ---------------- Local database (IndexedDB) ---------------- */
const DB = {
    db: null,
    open() {
        return new Promise((res, rej) => {
            const r = indexedDB.open('ts-tailor', 1);
            r.onupgradeneeded = () => {
                const d = r.result;
                for (const s of ['customers', 'orders']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
                if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
            };
            r.onsuccess = () => { this.db = r.result; res(); };
            r.onerror = () => rej(r.error);
        });
    },
    req(store, mode, fn) {
        return new Promise((res, rej) => {
            const tx = this.db.transaction(store, mode);
            const out = fn(tx.objectStore(store));
            tx.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
            tx.onerror = () => rej(tx.error);
        });
    },
    all(store) { return this.req(store, 'readonly', os => os.getAll()); },
    putMany(store, recs) { return recs.length ? this.req(store, 'readwrite', os => { recs.forEach(r => os.put(r)); }) : Promise.resolve(); },
    getMeta(k) { return this.req('meta', 'readonly', os => os.get(k)); },
    setMeta(k, v) { return this.req('meta', 'readwrite', os => { os.put(v, k); }); },
};

const S = { customers: new Map(), orders: new Map() };
const live = store => [...S[store].values()].filter(r => !r.deleted);

async function saveRecord(store, rec) {
    rec.updated_local = new Date().toISOString();
    rec._dirty = true;
    rec._ver = (rec._ver || 0) + 1;
    S[store].set(rec.id, rec);
    await DB.putMany(store, [rec]);
    scheduleSync();
}

/* ---------------- Sync with server ---------------- */
let syncing = false, syncAgain = false, syncTimer = null, lastError = null;

function pendingChanges() {
    let n = 0;
    for (const st of ['customers', 'orders']) for (const r of S[st].values()) if (r._dirty) n++;
    return n;
}
function setStatus() {
    const el = $('syncStatus'), n = pendingChanges();
    if (!navigator.onLine) {
        el.className = 'sync off';
        el.textContent = n ? `آف لائن — ${n} تبدیلیاں کمپیوٹر میں محفوظ` : 'آف لائن — سب کمپیوٹر میں محفوظ';
    } else if (lastError) {
        el.className = 'sync err';
        el.textContent = n ? `سرور سے رابطہ نہیں — ${n} باقی` : 'سرور سے رابطہ نہیں';
        el.title = lastError;
    } else if (syncing || n) {
        el.className = 'sync ok'; el.textContent = 'ڈیٹا بھیجا جا رہا ہے…';
    } else {
        el.className = 'sync ok'; el.textContent = 'آن لائن — سب محفوظ'; el.title = '';
    }
}
function scheduleSync(delay = 800) { clearTimeout(syncTimer); syncTimer = setTimeout(sync, delay); setStatus(); }

async function sync() {
    if (syncing) { syncAgain = true; return; }
    if (!navigator.onLine) { setStatus(); return; }
    syncing = true; setStatus();
    try {
        const since = await DB.getMeta('since');
        const changes = { customers: [], orders: [] }, sent = { customers: new Map(), orders: new Map() };
        for (const st of ['customers', 'orders']) {
            for (const r of S[st].values()) {
                if (!r._dirty) continue;
                const { _dirty, _ver, ...clean } = r;
                changes[st].push(clean); sent[st].set(r.id, r._ver);
            }
        }
        const resp = await fetch('/api/sync', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ since: since || null, changes }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.ok) throw new Error(data.error || ('HTTP ' + resp.status));

        for (const st of ['customers', 'orders']) {
            const updates = [];
            for (const [id, ver] of sent[st]) {                      // our changes are on the server now
                const r = S[st].get(id);
                if (r && r._ver === ver) { r._dirty = false; updates.push(r); }
            }
            for (const rec of data[st] || []) {                      // changes from the server / other devices
                const local = S[st].get(rec.id);
                if (local && local._dirty) continue;                 // keep newer local edit
                rec._dirty = false; rec._ver = local ? local._ver : 0;
                S[st].set(rec.id, rec); updates.push(rec);
            }
            await DB.putMany(st, updates);
        }
        await DB.setMeta('since', data.server_time);
        lastError = null;
    } catch (e) {
        lastError = e.message || String(e);
    } finally {
        syncing = false;
        refreshCounts(); refreshDatalists(); setStatus();
        if ($('listOverlay').classList.contains('open')) renderList();
        if (syncAgain) { syncAgain = false; scheduleSync(300); }
    }
}

/* ---------------- Build the form ---------------- */
function addRow(container, key, label, opts) {
    const row = document.createElement('div'); row.className = 'row';
    const isNum = !opts;
    row.innerHTML = `<label for="${key}">${label}</label>` +
        `<input id="${key}" data-m="${key}" autocomplete="off" ${isNum ? 'class="n" inputmode="decimal"' : `list="dl_${key}"`}>` +
        (opts ? `<datalist id="dl_${key}"></datalist>` : '');
    container.appendChild(row);
}
function addCheck(container, key, label) {
    const l = document.createElement('label'); l.className = 'ck';
    l.innerHTML = `<input type="checkbox" id="${key}" data-c="${key}"> ${label}`;
    container.appendChild(l);
}
function buildForm() {
    SHIRT.forEach(([k, l]) => addRow($('colShirt'), k, l));
    const sh = $('colShalwar'), radios = sh.querySelector('.radios');
    SHALWAR.forEach(([k, l]) => addRow(sh, k, l));
    sh.appendChild(radios);
    DESIGN.forEach(([k, l, o]) => addRow($('colDesign'), k, l, o));
    CHECKS_B.forEach(([k, l]) => addCheck($('colChecksB'), k, l));
    CHECKS_A.forEach(([k, l]) => addCheck($('colChecksA'), k, l));
    refreshDatalists();
}
function refreshDatalists() {
    const orders = live('orders');
    for (const [k, , defaults] of DESIGN) {
        const dl = $('dl_' + k); if (!dl) continue;
        const seen = new Set(defaults);
        for (const o of orders) { const v = String((o.measurements || {})[k] || '').trim(); if (v) seen.add(v); }
        dl.innerHTML = [...seen].slice(0, 60).map(v => `<option value="${esc(v)}">`).join('');
    }
}

/* ---------------- Form state ---------------- */
let cur = { customerId: null, orderId: null };
let formDirty = false;

function setVal(id, v) { const el = $(id); if (el) el.value = v ?? ''; }

function readMeasurements() {
    const m = {};
    TEXT_KEYS.forEach(k => m[k] = $(k).value.trim());
    m.daaman_type = (document.querySelector('[name=daaman_type]:checked') || {}).value || 'گول';
    CHECK_KEYS.forEach(k => m[k] = $(k).checked);
    return m;
}
function fillMeasurements(m) {
    m = m || {};
    TEXT_KEYS.forEach(k => setVal(k, m[k]));
    const straight = String(m.daaman_type || '').includes('سیدھا');
    document.querySelector(`[name=daaman_type][value="${straight ? 'سیدھا' : 'گول'}"]`).checked = true;
    CHECK_KEYS.forEach(k => $(k).checked = isTrue(m[k]));
}
function calc() {
    const total = num($('cloth_amount').value) + num($('stitching_amount').value);
    $('price').value = total ? total : '';
    $('balance').value = total || num($('advance').value) ? total - num($('advance').value) : '';
}

function nextCustomerNumber() {
    let max = 100;
    for (const c of S.customers.values()) max = Math.max(max, numPart(c.customer_number));
    return 'H' + (max + 1);
}
function nextOrderNumber() {
    let max = 0;
    for (const o of S.orders.values()) max = Math.max(max, numPart(o.order_number));
    return 'ORD-' + String(max + 1).padStart(4, '0');
}

function updateHeader() {
    const c = cur.customerId && S.customers.get(cur.customerId);
    const o = cur.orderId && S.orders.get(cur.orderId);
    $('custNoDisplay').textContent = c ? (c.customer_number || '—') : nextCustomerNumber();
    const tag = $('orderTag');
    if (o) {
        tag.innerHTML = `آرڈر <b class="n">${esc(o.order_number || '')}</b> (ترمیم)` +
            `<button type="button" id="btnSameCustomer">اسی گاہک کا نیا آرڈر</button>`;
        $('btnSameCustomer').onclick = newOrderSameCustomer;
    } else if (c) {
        tag.textContent = 'اسی گاہک کا نیا آرڈر';
    } else {
        tag.textContent = 'نیا گاہک — نیا آرڈر';
    }
}
function refreshCounts() {
    $('pendingCount').textContent = live('orders').filter(o => !DONE.includes(o.status)).length;
    $('customerCount').textContent = live('customers').length;
    updateHeader();
}

function confirmDiscard() {
    return !formDirty || confirm('اس فارم کی تبدیلیاں محفوظ نہیں ہوئیں۔ کیا انہیں چھوڑ دیں؟');
}

function clearForm() {
    ['name', 'phone', 'address', ...MONEY_KEYS, 'due_date'].forEach(k => setVal(k, ''));
    fillMeasurements({});
    setVal('order_date', today());
    $('status').value = 'زیر تکمیل';
    cur = { customerId: null, orderId: null };
    calc(); formDirty = false; updateHeader();
}
function newForm() {
    if (!confirmDiscard()) return;
    clearForm();
    $('searchNumber').value = ''; $('searchText').value = '';
    $('name').focus();
}
function newOrderSameCustomer() {
    if (!confirmDiscard()) return;
    cur.orderId = null;
    MONEY_KEYS.forEach(k => setVal(k, ''));
    setVal('due_date', ''); setVal('order_date', today());
    $('status').value = 'زیر تکمیل';
    calc(); formDirty = false; updateHeader();
    toast('اسی گاہک کا نیا آرڈر — ناپ پچھلے والا ہے');
    $('suit_count').focus();
}

function ordersOf(c) {
    return live('orders')
        .filter(o => o.customer_id === c.id || (c.customer_number && o.customer_number === c.customer_number))
        .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
}

/** Show a customer (and an order: the given one, else their latest) on the form. */
function openCustomer(c, order) {
    if (!c) return;
    order = order || ordersOf(c)[0] || null;
    setVal('name', c.name || (order && order.customer_name));
    setVal('phone', c.phone || (order && order.customer_phone));
    setVal('address', c.address || (order && order.address));
    fillMeasurements((order && order.measurements) || c.measurements);
    if (order) {
        setVal('suit_count', order.suit_count || '');
        const hasSplit = order.cloth_amount != null || order.stitching_amount != null;
        setVal('cloth_amount', hasSplit ? (num(order.cloth_amount) || '') : '');
        setVal('stitching_amount', hasSplit ? (num(order.stitching_amount) || '') : (num(order.price) || ''));
        setVal('advance', num(order.advance) || '');
        setVal('order_date', order.order_date || String(order.created_at || '').slice(0, 10));
        setVal('due_date', order.due_date || '');
        $('status').value = DONE.includes(order.status) ? 'ترسیل شدہ' : (['تیار', 'Ready'].includes(order.status) ? 'تیار' : 'زیر تکمیل');
    } else {
        MONEY_KEYS.forEach(k => setVal(k, '')); setVal('order_date', today()); setVal('due_date', '');
        $('status').value = 'زیر تکمیل';
    }
    cur = { customerId: c.id, orderId: order ? order.id : null };
    calc(); formDirty = false; updateHeader();
}
function openOrder(o) {
    let c = S.customers.get(o.customer_id);
    if (!c || c.deleted) c = live('customers').find(x => x.customer_number && x.customer_number === o.customer_number);
    if (!c) {   // old order without a customer record: make one so the order can still be edited
        c = { id: uid(), customer_number: o.customer_number || nextCustomerNumber(), name: o.customer_name || '',
              phone: o.customer_phone || '', address: o.address || '', measurements: o.measurements || {},
              created_at: new Date().toISOString() };
        S.customers.set(c.id, c);
    }
    openCustomer(c, o);
}

/* ---------------- Save ---------------- */
async function save() {
    const name = $('name').value.trim();
    if (!name) { toast('گاہک کا نام لازمی ہے', true); $('name').focus(); return null; }
    calc();
    const now = new Date().toISOString();
    const m = readMeasurements();
    const phone = $('phone').value.trim(), address = $('address').value.trim();

    let c = cur.customerId && S.customers.get(cur.customerId);
    if (!c) c = { id: uid(), customer_number: nextCustomerNumber(), created_at: now };
    Object.assign(c, { name, phone, address, measurements: m });
    await saveRecord('customers', c);

    let o = cur.orderId && S.orders.get(cur.orderId);
    if (!o) o = { id: uid(), order_number: nextOrderNumber(), created_at: now };
    Object.assign(o, {
        customer_id: c.id, customer_number: c.customer_number, customer_name: name,
        customer_phone: phone, address, measurements: m,
        suit_count: num($('suit_count').value), cloth_amount: num($('cloth_amount').value),
        stitching_amount: num($('stitching_amount').value), price: num($('price').value),
        advance: num($('advance').value), order_date: $('order_date').value || today(),
        due_date: $('due_date').value, status: $('status').value,
    });
    await saveRecord('orders', o);

    cur = { customerId: c.id, orderId: o.id };
    formDirty = false; refreshCounts(); refreshDatalists();
    toast('محفوظ ہو گیا ✓');
    return o;
}

/* ---------------- Slip (print) & WhatsApp ---------------- */
function rowsFor(fields, m) { return fields.filter(([k]) => String(m[k] ?? '').trim()).map(([k, l]) => [l, m[k]]); }
function checkedLabels(m) { return [...CHECKS_A, ...CHECKS_B].filter(([k]) => isTrue(m[k])).map(([, l]) => l); }

function buildSlip(o) {
    const m = o.measurements || {};
    const tbl = rows => rows.length ? `<table>${rows.map(([l, v]) => `<tr><td>${esc(l)}</td><td class="v">${esc(v)}</td></tr>`).join('')}</table>` : '<div>—</div>';
    const shirt = rowsFor(SHIRT, m); shirt.push(['دامن کی قسم', m.daaman_type || 'گول']);
    const bal = num(o.price) - num(o.advance);
    $('slip').innerHTML = `
        <div class="head"><div><div class="shop">${esc(SHOP)}</div>
            <div>آرڈر: <b class="n">${esc(o.order_number)}</b> &nbsp; رسید: <b class="n">${fmtDate(o.order_date)}</b></div></div>
            <div class="big">${esc(o.customer_number || '')}</div></div>
        <table>
            <tr><td>نام</td><td>${esc(o.customer_name)}</td><td>فون</td><td class="v">${esc(o.customer_phone || '—')}</td></tr>
            <tr><td>پتہ</td><td colspan="3">${esc(o.address || '—')}</td></tr>
            <tr><td>سوٹ واپسی</td><td class="v">${fmtDate(o.due_date) || '—'}</td><td>سوٹ تعداد</td><td class="v">${esc(o.suit_count || '—')}</td></tr>
        </table>
        <div class="grid2">
            <div><h4>قمیض</h4>${tbl(shirt)}</div>
            <div><h4>شلوار</h4>${tbl(rowsFor(SHALWAR, m))}</div>
        </div>
        <h4>ڈیزائن</h4>${tbl(rowsFor(DESIGN, m))}
        <div class="tags">${checkedLabels(m).map(esc).join(' • ') || ''}</div>
        <table>
            <tr><td>کپڑا رقم</td><td class="v">${money(o.cloth_amount)}</td><td>سلائی رقم</td><td class="v">${money(o.stitching_amount ?? o.price)}</td></tr>
            <tr><td>کل رقم</td><td class="v">${money(o.price)}</td><td>جمع رقم</td><td class="v">${money(o.advance)}</td></tr>
            <tr><td><b>باقی رقم</b></td><td class="v" colspan="3">Rs. ${money(bal)}</td></tr>
        </table>
        <div class="foot">${esc(SHOP)} — شکریہ</div>`;
}

function whatsappNumber(phone) {
    let d = digits(phone);
    if (!d) return '';
    if (d.startsWith('0092')) d = d.slice(2);
    if (d.startsWith('92') && d.length >= 12) return d;
    if (d.startsWith('0')) return '92' + d.slice(1);
    if (d.startsWith('3') && d.length === 10) return '92' + d;
    return d;
}
function whatsappText(o, kind) {
    const bal = num(o.price) - num(o.advance);
    if (kind === 'ready') {
        return [`السلام علیکم ${o.customer_name || ''}،`, `آپ کا سوٹ تیار ہے (آرڈر ${o.order_number || ''})۔`,
                `باقی رقم: Rs. ${money(bal)}`, 'براہ کرم تشریف لا کر وصول کر لیں۔', `— ${SHOP}`].join('\n');
    }
    const m = o.measurements || {};
    const L = [`*${SHOP} — آرڈر کی پرچی*`, `گاہک نمبر: ${o.customer_number || ''}`, `آرڈر نمبر: ${o.order_number || ''}`,
               `نام: ${o.customer_name || ''}`];
    if (o.order_date) L.push(`سوٹ رسید: ${fmtDate(o.order_date)}`);
    if (o.due_date) L.push(`*سوٹ واپسی: ${fmtDate(o.due_date)}*`);
    if (o.suit_count) L.push(`سوٹ تعداد: ${o.suit_count}`);
    L.push('', `کل رقم: Rs. ${money(o.price)}`, `جمع رقم: Rs. ${money(o.advance)}`, `*باقی رقم: Rs. ${money(bal)}*`);
    const sec = (t, rows) => { if (rows.length) L.push('', `*${t}*`, ...rows.map(([l, v]) => `${l}: ${v}`)); };
    const shirt = rowsFor(SHIRT, m); if (shirt.length) shirt.push(['دامن کی قسم', m.daaman_type || 'گول']);
    sec('قمیض', shirt); sec('شلوار', rowsFor(SHALWAR, m)); sec('ڈیزائن', rowsFor(DESIGN, m));
    const ck = checkedLabels(m); if (ck.length) L.push('', '*اضافی:* ' + ck.join('، '));
    L.push('', 'شکریہ!');
    return L.join('\n');
}
function openWhatsApp(o, kind = 'slip') {
    const n = whatsappNumber(o.customer_phone);
    const url = `https://wa.me/${n}?text=${encodeURIComponent(whatsappText(o, kind))}`;
    if (!navigator.onLine) toast('انٹرنیٹ نہیں — پیغام انٹرنیٹ آنے پر جائے گا', true);
    window.open(url, '_blank');
}

async function saveIfNeeded() {
    if (formDirty || !cur.orderId) return await save();
    return S.orders.get(cur.orderId);
}

/* ---------------- Search ---------------- */
function searchByNumber() {
    const q = $('searchNumber').value.trim().toUpperCase();
    if (!q) return;
    if (!confirmDiscard()) return;
    const o = live('orders').find(x => String(x.order_number || '').toUpperCase() === q);
    if (o) { openOrder(o); toast('آرڈر کھل گیا'); return; }
    const onlyDigits = /^\d+$/.test(q);
    const c = live('customers').find(x => {
        const cn = String(x.customer_number || '').toUpperCase();
        return cn === q || (onlyDigits && numPart(cn) === parseInt(q, 10));
    });
    if (c) { openCustomer(c); toast('گاہک مل گیا'); }
    else toast(`نمبر ${q} نہیں ملا`, true);
}

let acIndex = -1, acItems = [];
function searchText() {
    const q = $('searchText').value.trim().toLowerCase(), box = $('searchResults');
    if (q.length < 1) { box.classList.remove('open'); return; }
    const qd = digits(q);
    acItems = live('customers').filter(c => {
        const name = String(c.name || '').toLowerCase();
        const ph = digits(c.phone);
        return name.includes(q) || (qd.length >= 3 && ph.includes(qd)) || String(c.customer_number || '').toLowerCase() === q;
    }).slice(0, 30);
    acIndex = -1;
    box.innerHTML = acItems.length
        ? acItems.map((c, i) => `<div class="ac-item" data-i="${i}"><span>${esc(c.name)}</span><span class="n">${esc(c.phone || '')} &nbsp; <b>${esc(c.customer_number || '')}</b></span></div>`).join('')
        : '<div class="ac-empty">کوئی گاہک نہیں ملا</div>';
    box.classList.add('open');
}
function pickSearch(i) {
    const c = acItems[i]; if (!c) return;
    $('searchResults').classList.remove('open');
    if (!confirmDiscard()) return;
    openCustomer(c);
    $('searchText').value = '';
}

/* ---------------- List (لسٹ) ---------------- */
let listFilter = 'all';
function renderList() {
    const q = $('listSearch').value.trim().toLowerCase(), qd = digits(q), t = today();
    let rows = live('orders').sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    if (listFilter === 'today') rows = rows.filter(o => o.due_date && o.due_date <= t && !DONE.includes(o.status));
    else if (listFilter !== 'all') rows = rows.filter(o => (DONE.includes(o.status) ? 'ترسیل شدہ' : ['تیار', 'Ready'].includes(o.status) ? 'تیار' : 'زیر تکمیل') === listFilter);
    if (q) rows = rows.filter(o =>
        String(o.customer_name || '').toLowerCase().includes(q) ||
        String(o.customer_number || '').toLowerCase().includes(q) ||
        String(o.order_number || '').toLowerCase().includes(q) ||
        (qd.length >= 3 && digits(o.customer_phone).includes(qd)));
    const total = rows.length; rows = rows.slice(0, 300);
    $('listBody').innerHTML = rows.map(o => {
        const st = DONE.includes(o.status) ? 'ترسیل شدہ' : (['تیار', 'Ready'].includes(o.status) ? 'تیار' : 'زیر تکمیل');
        const late = o.due_date && o.due_date < t && st !== 'ترسیل شدہ';
        return `<tr class="${late ? 'late' : ''}" data-id="${esc(o.id)}">
            <td class="n"><b>${esc(o.customer_number || '')}</b><br><small>${esc(o.order_number || '')}</small></td>
            <td>${esc(o.customer_name || '')}</td>
            <td class="n">${esc(o.customer_phone || '')}</td>
            <td class="n">${fmtDate(o.order_date)}</td>
            <td class="n">${fmtDate(o.due_date)}${late ? ' ⚠' : ''}</td>
            <td class="n">${money(num(o.price) - num(o.advance))}</td>
            <td><select data-act="status">${['زیر تکمیل', 'تیار', 'ترسیل شدہ'].map(s => `<option ${s === st ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
            <td style="white-space:nowrap"><button class="tbtn open" data-act="open">کھولیں</button><button class="tbtn" data-act="wa" title="واٹس ایپ: سوٹ تیار ہے">📱 تیار</button><button class="tbtn del" data-act="del" title="حذف کریں">🗑</button></td>
        </tr>`;
    }).join('') || '<tr><td colspan="8" style="text-align:center;padding:20px">کوئی آرڈر نہیں</td></tr>';
    $('listFoot').textContent = total > 300 ? `${total} میں سے پہلے 300 دکھائے گئے — تلاش سے کم کریں` : `کل: ${total}`;
}
function openList() { $('listOverlay').classList.add('open'); renderList(); $('listSearch').focus(); }
function closeList() { $('listOverlay').classList.remove('open'); }

async function onListAction(e) {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const tr = el.closest('tr'), o = tr && S.orders.get(tr.dataset.id); if (!o) return;
    const act = el.dataset.act;
    if (act === 'open' && e.type === 'click') {
        if (!confirmDiscard()) return;
        openOrder(o); closeList();
    } else if (act === 'wa' && e.type === 'click') {
        openWhatsApp(o, 'ready');
    } else if (act === 'del' && e.type === 'click') {
        if (!confirm(`آرڈر ${o.order_number} (${o.customer_name}) حذف کریں؟`)) return;
        o.deleted = true; await saveRecord('orders', o);
        if (cur.orderId === o.id) clearForm();
        refreshCounts(); renderList(); toast('آرڈر حذف ہو گیا');
    } else if (act === 'status' && e.type === 'change') {
        o.status = el.value; await saveRecord('orders', o);
        if (cur.orderId === o.id) $('status').value = o.status;
        refreshCounts(); toast('حالت تبدیل ہو گئی');
    }
}

/* ---------------- Keyboard: Enter moves to next box (like the desktop app) ---------------- */
function focusables() {
    return [...document.querySelectorAll('.cust-row input, .measure input:not([type=radio]), .money input:not([readonly]), .money select')];
}
function onEnter(e) {
    if (e.key !== 'Enter' || e.target.closest('.overlay') || e.target.closest('.topbar')) return;
    const list = focusables(), i = list.indexOf(e.target);
    if (i >= 0) { e.preventDefault(); (list[i + 1] || $('btnSave')).focus(); }
}

/* ---------------- Start ---------------- */
async function start() {
    buildForm();
    await DB.open();
    for (const st of ['customers', 'orders']) (await DB.all(st)).forEach(r => S[st].set(r.id, r));
    clearForm(); refreshCounts(); refreshDatalists(); setStatus();

    document.querySelector('.app').addEventListener('input', e => {
        if (e.target.closest('.topbar')) return;
        formDirty = true;
        if (['cloth_amount', 'stitching_amount', 'advance'].includes(e.target.id)) calc();
    });
    document.querySelector('.app').addEventListener('change', e => { if (!e.target.closest('.topbar')) formDirty = true; });
    document.addEventListener('keydown', onEnter);
    document.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
        if (e.key === 'Escape') { closeList(); $('searchResults').classList.remove('open'); }
    });

    $('searchNumber').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); searchByNumber(); } });
    $('searchText').addEventListener('input', searchText);
    $('searchText').addEventListener('keydown', e => {
        const items = $('searchResults').querySelectorAll('.ac-item');
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            acIndex = Math.max(0, Math.min(items.length - 1, acIndex + (e.key === 'ArrowDown' ? 1 : -1)));
            items.forEach((el, i) => el.classList.toggle('sel', i === acIndex));
        } else if (e.key === 'Enter') { e.preventDefault(); pickSearch(acIndex >= 0 ? acIndex : 0); }
    });
    $('searchResults').addEventListener('mousedown', e => { const it = e.target.closest('.ac-item'); if (it) { e.preventDefault(); pickSearch(+it.dataset.i); } });
    document.addEventListener('click', e => { if (!e.target.closest('.ac-wrap')) $('searchResults').classList.remove('open'); });

    $('btnNew').onclick = newForm;
    $('btnSave').onclick = save;
    $('btnPrint').onclick = async () => { const o = await saveIfNeeded(); if (o) { buildSlip(o); setTimeout(() => window.print(), 50); } };
    $('btnWhatsApp').onclick = async () => { const o = await saveIfNeeded(); if (o) openWhatsApp(o, 'slip'); };
    $('btnList').onclick = openList;
    $('btnClose').onclick = () => {
        if (!confirmDiscard()) return;
        clearForm();
        if (window.matchMedia('(display-mode: standalone)').matches) window.close();
    };
    $('listClose').onclick = closeList;
    $('listOverlay').addEventListener('click', e => { if (e.target.id === 'listOverlay') closeList(); });
    $('listSearch').addEventListener('input', renderList);
    $('listChips').addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        listFilter = b.dataset.f;
        $('listChips').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
        renderList();
    });
    $('listBody').addEventListener('click', onListAction);
    $('listBody').addEventListener('change', onListAction);

    window.addEventListener('online', () => scheduleSync(100));
    window.addEventListener('offline', setStatus);
    window.addEventListener('beforeunload', e => { if (formDirty) { e.preventDefault(); e.returnValue = ''; } });
    setInterval(() => scheduleSync(0), 60000);
    scheduleSync(100);

    // Offline support + "install on desktop"
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    window.addEventListener('beforeinstallprompt', e => {
        e.preventDefault();
        if ($('btnInstall')) return;
        const b = document.createElement('button');
        b.id = 'btnInstall'; b.className = 'btn b-blue'; b.textContent = 'ڈیسک ٹاپ پر انسٹال کریں';
        b.onclick = async () => { e.prompt(); await e.userChoice; b.remove(); };
        document.querySelector('.actions').appendChild(b);
    });

    $('name').focus();
}

start().catch(err => { console.error(err); toast('خرابی: ' + err.message, true); });
