/*!
 * 치이카와 합동 피클 비서실 — 부부 합동 가계부 · 자산 관리
 *
 *  kind='ledger' / kind='asset' 항목을 그리고, 저장·수정·삭제를 app.js 에 맡깁니다.
 *  (암호화는 app.js 의 save/remove 를 거치면서 자동으로 적용돼요)
 */
(function (global) {
  'use strict';

  var EXPENSE_CATEGORIES = [
    { id: 'food', label: '식비', color: '#FFD9E2' },
    { id: 'cafe', label: '카페·간식', color: '#FFE3C2' },
    { id: 'living', label: '생활·마트', color: '#FFF1B8' },
    { id: 'home', label: '주거·공과금', color: '#D8ECFF' },
    { id: 'transport', label: '교통·차량', color: '#CFE9FF' },
    { id: 'shopping', label: '쇼핑', color: '#E9DEFF' },
    { id: 'health', label: '의료·건강', color: '#D6F5E6' },
    { id: 'gift', label: '경조사·선물', color: '#FFDDE8' },
    { id: 'etc', label: '기타', color: '#EDE3D6' }
  ];

  var INCOME_CATEGORIES = [
    { id: 'salary', label: '급여', color: '#CFF3E2' },
    { id: 'side', label: '부수입', color: '#D9ECFF' },
    { id: 'finance', label: '금융수입', color: '#FFF1B8' },
    { id: 'etc', label: '기타', color: '#EDE3D6' }
  ];

  var ASSET_KINDS = [
    { id: 'deposit', label: '예금·적금', color: '#CFF3E2' },
    { id: 'invest', label: '주식·ETF·펀드', color: '#D9ECFF' },
    { id: 'estate', label: '부동산', color: '#FFE3C2' },
    { id: 'pension', label: '연금·보험', color: '#E9DEFF' },
    { id: 'cash', label: '현금·기타', color: '#FFF1B8' }
  ];

  var DEBT_KINDS = [
    { id: 'mortgage', label: '주담대', color: '#FFD9E2' },
    { id: 'credit', label: '신용대출', color: '#FFDDE8' },
    { id: 'jeonse', label: '전세대출', color: '#FFE3C2' },
    { id: 'card', label: '카드·할부', color: '#EDE3D6' },
    { id: 'etc', label: '기타', color: '#E7DCCC' }
  ];

  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  function $(id) { return document.getElementById(id); }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function monthOf(isoDate) {
    return String(isoDate || '').slice(0, 7);
  }

  function currentMonthKey() { return monthOf(todayISO()); }

  function monthLabel(key) {
    var p = String(key || '').split('-');
    if (p.length < 2) return key;
    return p[0] + '년 ' + parseInt(p[1], 10) + '월';
  }

  function shiftMonthKey(key, delta) {
    var p = String(key || '').split('-');
    var y = parseInt(p[0], 10) || new Date().getFullYear();
    var m = parseInt(p[1], 10) || 1;
    var d = new Date(y, m - 1 + delta, 1);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  }

  function num(value) {
    var n = Number(value);
    return isFinite(n) ? Math.round(n) : 0;
  }

  function money(n) { return num(n).toLocaleString('ko-KR'); }
  function won(n) { return money(n) + '원'; }

  function digitsOf(text) {
    return String(text == null ? '' : text).replace(/[^0-9]/g, '').slice(0, 13);
  }

  function withComma(text) {
    var d = digitsOf(text);
    if (!d) return '';
    return Number(d).toLocaleString('ko-KR');
  }

  function shortDate(isoDate) {
    var p = String(isoDate || '').split('-');
    if (p.length < 3) return isoDate || '';
    return parseInt(p[1], 10) + '.' + p[2];
  }

  function weekdayOf(isoDate) {
    var p = String(isoDate || '').split('-');
    if (p.length < 3) return '';
    var d = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    if (isNaN(d.getTime())) return '';
    return WEEKDAYS[d.getDay()];
  }

  function stampOf(ts) {
    var n = Number(ts);
    if (!n) return '';
    var d = new Date(n);
    return (d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function shortStamp(ts) {
    var n = Number(ts);
    if (!n) return '';
    var d = new Date(n);
    return (d.getMonth() + 1) + '.' + d.getDate();
  }

  function categoryOf(list, id) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id || list[i].label === id) return list[i];
    }
    return { id: id || 'etc', label: id || '기타', color: '#EDE3D6' };
  }

  function subKindOf(it) {
    if (!it) return 'etc';
    return it.subKind || it.assetKind || it.detailKind || 'etc';
  }

  function categoriesFor(type) {
    return type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  }

  function kindsFor(type) {
    return type === 'debt' ? DEBT_KINDS : ASSET_KINDS;
  }

  function newId(prefix) {
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  function create(api) {
    var state = {
      month: currentMonthKey(),
      filter: 'all',
      type: 'expense',
      editingId: null,
      assetType: 'asset',
      assetEditingId: null,
      bound: false
    };

    /* ─────────────────────────── 공통 ─────────────────────────── */

    function ledgerList() {
      var list = api.list('ledger') || [];
      return list.filter(function (it) { return it && it.date; });
    }

    function assetList() {
      var list = api.list('asset') || [];
      return list.filter(function (it) { return it && (it.type === 'asset' || it.type === 'debt'); });
    }

    function monthData(items, key) {
      var out = { income: 0, expense: 0, balance: 0, count: 0, byCat: {}, monthItems: [] };
      items.forEach(function (it) {
        if (monthOf(it.date) !== key) return;
        out.count += 1;
        out.monthItems.push(it);
        var amount = num(it.amount);
        if (it.type === 'income') {
          out.income += amount;
        } else {
          out.expense += amount;
          var cid = it.category || 'etc';
          out.byCat[cid] = (out.byCat[cid] || 0) + amount;
        }
      });
      out.balance = out.income - out.expense;
      return out;
    }

    /* ─────────────────────────── 가계부 ─────────────────────────── */

    function renderMonthHeader() {
      var label = $('ledgerMonthLabel');
      if (label) label.textContent = monthLabel(state.month);
      var isNow = state.month === currentMonthKey();
      var todayBtn = $('ledgerTodayBtn');
      if (todayBtn) todayBtn.hidden = isNow;
    }

    function renderSummary(data) {
      var host = $('ledgerSummary');
      if (!host) return;
      var balanceTone = data.balance > 0 ? 'is-positive' : (data.balance < 0 ? 'is-negative' : 'is-zero');
      host.innerHTML =
        '<article class="sum-card sum-income">' +
          '<p class="sum-label"><span aria-hidden="true">💰</span> 총 수입</p>' +
          '<p class="sum-value">' + money(data.income) + '<span>원</span></p>' +
        '</article>' +
        '<article class="sum-card sum-expense">' +
          '<p class="sum-label"><span aria-hidden="true">💸</span> 총 지출</p>' +
          '<p class="sum-value">' + money(data.expense) + '<span>원</span></p>' +
        '</article>' +
        '<article class="sum-card sum-balance ' + balanceTone + '">' +
          '<p class="sum-label"><span aria-hidden="true">🧺</span> 이번 달 잔액</p>' +
          '<p class="sum-value">' + (data.balance < 0 ? '-' : '') + money(Math.abs(data.balance)) + '<span>원</span></p>' +
          '<p class="sum-note">' + (data.count ? data.count + '건 기록 · 수입 − 지출' : '아직 기록이 없어요') + '</p>' +
        '</article>';
    }

    function renderBreakdown(data) {
      var host = $('ledgerBreakdown');
      if (!host) return;
      var keys = Object.keys(data.byCat).filter(function (k) { return data.byCat[k] > 0; });
      if (!keys.length) {
        host.innerHTML = '<p class="empty-hint">이번 달 지출이 아직 없어요. 내역을 적으면 여기에 모양이 생겨요 🍰</p>';
        return;
      }
      keys.sort(function (a, b) { return data.byCat[b] - data.byCat[a]; });
      var total = data.expense || 1;
      var html = '<ul class="cat-bars">';
      keys.forEach(function (cid) {
        var cat = categoryOf(EXPENSE_CATEGORIES, cid);
        var amount = data.byCat[cid];
        var pct = Math.round((amount / total) * 1000) / 10;
        html += '<li class="cat-bar">' +
          '<div class="cat-bar-head">' +
            '<span class="cat-chip" style="--cat:' + cat.color + '">' + esc(cat.label) + '</span>' +
            '<span class="cat-bar-amount">' + won(amount) + '</span>' +
            '<span class="cat-bar-pct">' + pct + '%</span>' +
          '</div>' +
          '<div class="cat-track"><span class="cat-fill" style="width:' + Math.max(2, Math.min(100, pct)) + '%;background:' + cat.color + '"></span></div>' +
        '</li>';
      });
      html += '</ul>';
      html += '<p class="cat-total">이번 달 지출 합계 <strong>' + won(data.expense) + '</strong></p>';
      host.innerHTML = html;
    }

    function renderCategoryOptions(force) {
      var select = $('ledgerCategory');
      if (!select) return;
      if (!force && select.dataset.type === state.type && select.options.length) return;
      var list = categoriesFor(state.type);
      var prev = select.value;
      select.innerHTML = list.map(function (c) {
        return '<option value="' + c.id + '">' + esc(c.label) + '</option>';
      }).join('');
      select.dataset.type = state.type;
      if (prev && list.some(function (c) { return c.id === prev; })) select.value = prev;
    }

    function renderTypeToggle() {
      Array.prototype.forEach.call(document.querySelectorAll('#ledgerTypeToggle .seg-btn'), function (btn) {
        var on = btn.getAttribute('data-type') === state.type;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      var saveBtn = $('ledgerSaveBtn');
      if (saveBtn) saveBtn.textContent = state.editingId ? '수정 저장' : (state.type === 'income' ? '수입 기록하기' : '지출 기록하기');
      var title = $('ledgerFormTitle');
      if (title) {
        title.innerHTML = '<span aria-hidden="true">' + (state.editingId ? '📝' : '✏️') + '</span> ' + (state.editingId ? '내역 수정' : '내역 적기');
      }
      var cancel = $('ledgerCancelEdit');
      if (cancel) cancel.hidden = !state.editingId;
    }

    function renderList(data) {
      var host = $('ledgerList');
      if (!host) return;
      var filter = state.filter;
      var items = data.monthItems.slice().filter(function (it) {
        if (filter === 'expense') return it.type !== 'income';
        if (filter === 'income') return it.type === 'income';
        return true;
      });
      items.sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return num(b.createdAt) - num(a.createdAt);
      });

      var countEl = $('ledgerCount');
      if (countEl) countEl.textContent = items.length + '건';
      var empty = $('ledgerEmpty');
      if (empty) {
        empty.hidden = items.length > 0;
        empty.textContent = data.count
          ? '이 필터에는 내역이 없어요.'
          : '이번 달 내역이 아직 없어요. 첫 기록을 남겨 볼까요? 🌱';
      }

      var html = '';
      items.forEach(function (it) {
        var isIncome = it.type === 'income';
        var cat = categoryOf(isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES, it.category);
        html += '<li class="entry-row' + (isIncome ? ' is-income' : '') + '" data-id="' + esc(it.id) + '">' +
          '<div class="entry-date"><strong>' + esc(shortDate(it.date)) + '</strong><span>' + esc(weekdayOf(it.date)) + '</span></div>' +
          '<div class="entry-main">' +
            '<span class="cat-chip" style="--cat:' + cat.color + '">' + esc(cat.label) + '</span>' +
            '<span class="entry-memo">' + (it.memo ? esc(it.memo) : '<span class="muted">내용 없음</span>') + '</span>' +
            (it.author ? '<span class="entry-author">' + esc(it.author) + '</span>' : '') +
          '</div>' +
          '<div class="entry-amount">' + (isIncome ? '+' : '−') + money(Math.abs(num(it.amount))) + '원</div>' +
          '<div class="entry-actions">' +
            '<button class="mini-btn" type="button" data-act="edit" aria-label="수정" title="수정">✏️</button>' +
            '<button class="mini-btn" type="button" data-act="del" aria-label="삭제" title="삭제">🗑️</button>' +
          '</div>' +
        '</li>';
      });
      host.innerHTML = html;
    }

    function renderLedger() {
      renderMonthHeader();
      var items = ledgerList();
      var data = monthData(items, state.month);
      renderSummary(data);
      renderBreakdown(data);
      renderCategoryOptions();
      renderTypeToggle();
      renderList(data);
      var author = $('ledgerAuthor');
      if (author && !author.value && document.activeElement !== author && api.me()) {
        author.value = api.me();
      }
      var hint = $('ledgerListSub');
      if (hint) hint.textContent = monthLabel(state.month) + ' 내역이에요';
    }

    /* ─────────────────────────── 자산 ─────────────────────────── */

    function assetTotals(items) {
      var out = { asset: 0, debt: 0, net: 0, byKind: {} };
      items.forEach(function (it) {
        var amount = num(it.amount);
        if (it.type === 'debt') {
          out.debt += amount;
        } else {
          out.asset += amount;
          var k = subKindOf(it);
          out.byKind[k] = (out.byKind[k] || 0) + amount;
        }
      });
      out.net = out.asset - out.debt;
      return out;
    }

    function renderNetworth(totals) {
      var host = $('networthCard');
      if (!host) return;
      var debtRatio = totals.asset > 0 ? Math.round((totals.debt / totals.asset) * 1000) / 10 : 0;
      var tone = totals.net >= 0 ? 'is-positive' : 'is-negative';

      var compHtml = '';
      var keys = Object.keys(totals.byKind).filter(function (k) { return totals.byKind[k] > 0; });
      keys.sort(function (a, b) { return totals.byKind[b] - totals.byKind[a]; });
      if (keys.length) {
        var segs = '';
        var legend = '';
        keys.forEach(function (k) {
          var kind = categoryOf(ASSET_KINDS, k);
          var pct = Math.round((totals.byKind[k] / (totals.asset || 1)) * 1000) / 10;
          segs += '<span class="comp-seg" style="width:' + pct + '%;background:' + kind.color + '" title="' + esc(kind.label) + ' ' + pct + '%"></span>';
          legend += '<li><span class="comp-dot" style="background:' + kind.color + '"></span>' + esc(kind.label) +
            '<strong>' + won(totals.byKind[k]) + '</strong><span class="comp-pct">' + pct + '%</span></li>';
        });
        compHtml = '<div class="asset-composition">' +
          '<p class="comp-title">자산 구성 비중</p>' +
          '<div class="comp-bar">' + segs + '</div>' +
          '<ul class="comp-legend">' + legend + '</ul>' +
        '</div>';
      } else {
        compHtml = '<div class="asset-composition">' +
          '<p class="comp-title">자산 구성 비중</p>' +
          '<p class="empty-hint">자산을 추가하면 비중이 여기에 그려져요 💎</p>' +
        '</div>';
      }

      host.innerHTML =
        '<div class="networth-card ' + tone + '">' +
          '<div class="networth-main">' +
            '<p class="networth-label"><span aria-hidden="true">💎</span> 순자산</p>' +
            '<p class="networth-value">' + (totals.net < 0 ? '−' : '') + money(Math.abs(totals.net)) + '<span>원</span></p>' +
            '<p class="networth-note">총 자산 ' + won(totals.asset) + ' − 총 부채 ' + won(totals.debt) + '</p>' +
          '</div>' +
          '<div class="networth-side">' +
            '<div class="nw-mini nw-asset"><span>총 자산</span><strong>' + money(totals.asset) + '원</strong></div>' +
            '<div class="nw-mini nw-debt"><span>총 부채</span><strong>' + money(totals.debt) + '원</strong></div>' +
            '<div class="nw-mini nw-ratio"><span>부채 비율</span><strong>' + debtRatio + '%</strong></div>' +
          '</div>' +
        '</div>' + compHtml;
    }

    function renderAssetKinds(force) {
      var select = $('assetKind');
      if (!select) return;
      if (!force && select.dataset.type === state.assetType && select.options.length) return;
      var list = kindsFor(state.assetType);
      var prev = select.value;
      select.innerHTML = list.map(function (k) {
        return '<option value="' + k.id + '">' + esc(k.label) + '</option>';
      }).join('');
      select.dataset.type = state.assetType;
      if (prev && list.some(function (k) { return k.id === prev; })) select.value = prev;
    }

    function renderAssetTypeToggle() {
      Array.prototype.forEach.call(document.querySelectorAll('#assetTypeToggle .seg-btn'), function (btn) {
        var on = btn.getAttribute('data-type') === state.assetType;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      var saveBtn = $('assetSaveBtn');
      if (saveBtn) saveBtn.textContent = state.assetEditingId ? '수정 저장' : (state.assetType === 'debt' ? '부채 추가' : '자산 추가');
      var title = $('assetFormTitle');
      if (title) {
        title.innerHTML = '<span aria-hidden="true">' + (state.assetEditingId ? '📝' : '➕') + '</span> ' +
          (state.assetEditingId ? '항목 수정' : (state.assetType === 'debt' ? '부채 추가' : '자산 추가'));
      }
      var cancel = $('assetCancelEdit');
      if (cancel) cancel.hidden = !state.assetEditingId;
    }

    function assetRow(it) {
      var isDebt = it.type === 'debt';
      var kind = categoryOf(isDebt ? DEBT_KINDS : ASSET_KINDS, subKindOf(it));
      var meta = [];
      if (it.owner) meta.push(it.owner);
      if (it.memo) meta.push(it.memo);
      return '<li class="asset-row" data-id="' + esc(it.id) + '">' +
        '<span class="asset-kind" style="--cat:' + kind.color + '">' + esc(kind.label) + '</span>' +
        '<div class="asset-main">' +
          '<strong class="asset-name">' + esc(it.name || '이름 없는 항목') + '</strong>' +
          '<span class="asset-meta">' + (meta.length ? esc(meta.join(' · ')) : '<span class="muted">메모 없음</span>') + '</span>' +
        '</div>' +
        '<div class="asset-amount">' + money(Math.abs(num(it.amount))) + '원</div>' +
        '<div class="asset-updated">' + (it.updatedAt ? shortStamp(it.updatedAt) + ' 수정' : '') + '</div>' +
        '<div class="asset-actions">' +
          '<button class="mini-btn" type="button" data-act="edit" aria-label="수정" title="수정">✏️</button>' +
          '<button class="mini-btn" type="button" data-act="del" aria-label="삭제" title="삭제">🗑️</button>' +
        '</div>' +
      '</li>';
    }

    function renderAssetList(items, totals) {
      var host = $('assetList');
      if (!host) return;
      var assets = items.filter(function (it) { return it.type !== 'debt'; });
      var debts = items.filter(function (it) { return it.type === 'debt'; });
      var sortFn = function (a, b) { return num(b.amount) - num(a.amount); };
      assets.sort(sortFn);
      debts.sort(sortFn);

      var countEl = $('assetCount');
      if (countEl) countEl.textContent = items.length + '개';

      var empty = $('assetEmpty');
      if (empty) empty.hidden = items.length > 0;

      var html = '';
      if (assets.length) {
        html += '<div class="asset-group"><div class="asset-group-head"><h4>🏦 자산</h4><span>' + won(totals.asset) + '</span></div>' +
          '<ul class="asset-rows">' + assets.map(assetRow).join('') + '</ul></div>';
      }
      if (debts.length) {
        html += '<div class="asset-group"><div class="asset-group-head"><h4>📉 부채</h4><span>' + won(totals.debt) + '</span></div>' +
          '<ul class="asset-rows">' + debts.map(assetRow).join('') + '</ul></div>';
      }
      host.innerHTML = html;
    }

    function renderAssets() {
      var items = assetList();
      var totals = assetTotals(items);
      renderNetworth(totals);
      renderAssetKinds();
      renderAssetTypeToggle();
      renderAssetList(items, totals);
    }

    function render() {
      renderLedger();
      renderAssets();
    }

    /* ─────────────────────────── 폼 동작 ─────────────────────────── */

    function resetLedgerForm(keepType) {
      state.editingId = null;
      if (!keepType) state.type = 'expense';
      var date = $('ledgerDate');
      if (date) date.value = todayISO();
      var amount = $('ledgerAmount');
      if (amount) amount.value = '';
      var memo = $('ledgerMemo');
      if (memo) memo.value = '';
      var author = $('ledgerAuthor');
      if (author) author.value = api.me() || '';
      renderCategoryOptions(true);
      renderTypeToggle();
      render();
    }

    function startEditLedger(id) {
      var item = ledgerList().filter(function (it) { return it.id === id; })[0];
      if (!item) return;
      state.editingId = id;
      state.type = item.type === 'income' ? 'income' : 'expense';
      var date = $('ledgerDate');
      if (date) date.value = item.date || todayISO();
      renderCategoryOptions(true);
      var cat = $('ledgerCategory');
      if (cat) cat.value = item.category || 'etc';
      var amount = $('ledgerAmount');
      if (amount) amount.value = money(item.amount);
      var memo = $('ledgerMemo');
      if (memo) memo.value = item.memo || '';
      var author = $('ledgerAuthor');
      if (author) author.value = item.author || api.me() || '';
      renderTypeToggle();
      var form = $('ledgerForm');
      if (form && form.scrollIntoView) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      var target = $('ledgerAmount');
      if (target) window.setTimeout(function () { target.focus(); target.select(); }, 220);
    }

    function submitLedger() {
      var dateEl = $('ledgerDate');
      var amountEl = $('ledgerAmount');
      var memoEl = $('ledgerMemo');
      var authorEl = $('ledgerAuthor');
      var catEl = $('ledgerCategory');

      var date = dateEl && dateEl.value ? dateEl.value : todayISO();
      var amount = num(digitsOf(amountEl ? amountEl.value : ''));
      if (!amount) {
        api.toast('금액을 먼저 적어 주세요 💸', 'warn');
        if (amountEl) amountEl.focus();
        return;
      }
      var category = catEl && catEl.value ? catEl.value : 'etc';
      var memo = memoEl ? String(memoEl.value || '').trim().slice(0, 60) : '';
      var author = authorEl ? String(authorEl.value || '').trim().slice(0, 12) : '';
      if (!author) author = api.me() || '';

      var item = {
        id: state.editingId || newId('ledger'),
        kind: 'ledger',
        date: date,
        type: state.type === 'income' ? 'income' : 'expense',
        category: category,
        amount: amount,
        memo: memo,
        author: author,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };

      var editing = state.editingId;
      if (editing) {
        var prev = ledgerList().filter(function (it) { return it.id === editing; })[0];
        if (prev && prev.createdAt) item.createdAt = prev.createdAt;
      }

      api.save(item).then(function () {
        api.toast(editing ? '내역을 고쳤어요 ✏️' : '내역을 기록했어요 📒', 'good');
        resetLedgerForm(true);
        // 기록한 달로 이동
        state.month = monthOf(date);
        render();
      }).catch(function (err) {
        api.toast(err && err.message ? err.message : '저장하지 못했어요.', 'warn');
      });
    }

    function deleteLedger(id) {
      var item = ledgerList().filter(function (it) { return it.id === id; })[0];
      if (!item) return;
      var cat = categoryOf(item.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES, item.category);
      api.ask({
        title: '내역을 지울까요?',
        text: shortDate(item.date) + ' ' + cat.label + ' · ' + won(item.amount) + (item.memo ? ' · ' + item.memo : ''),
        okText: '지우기',
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        api.remove(id).then(function () {
          api.toast('내역을 지웠어요.', '');
          render();
        }).catch(function () { api.toast('지우지 못했어요.', 'warn'); });
      });
    }

    function resetAssetForm(keepType) {
      state.assetEditingId = null;
      if (!keepType) state.assetType = 'asset';
      var name = $('assetName');
      if (name) name.value = '';
      var amount = $('assetAmount');
      if (amount) amount.value = '';
      var owner = $('assetOwner');
      if (owner) owner.value = '공동';
      var memo = $('assetMemo');
      if (memo) memo.value = '';
      renderAssetKinds(true);
      renderAssetTypeToggle();
      render();
    }

    function startEditAsset(id) {
      var item = assetList().filter(function (it) { return it.id === id; })[0];
      if (!item) return;
      state.assetEditingId = id;
      state.assetType = item.type === 'debt' ? 'debt' : 'asset';
      renderAssetKinds(true);
      var kind = $('assetKind');
      if (kind) kind.value = subKindOf(item);
      var name = $('assetName');
      if (name) name.value = item.name || '';
      var amount = $('assetAmount');
      if (amount) amount.value = money(item.amount);
      var owner = $('assetOwner');
      if (owner) owner.value = item.owner || '공동';
      var memo = $('assetMemo');
      if (memo) memo.value = item.memo || '';
      renderAssetTypeToggle();
      var form = $('assetForm');
      if (form && form.scrollIntoView) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      var target = $('assetName');
      if (target) window.setTimeout(function () { target.focus(); target.select(); }, 220);
    }

    function submitAsset() {
      var kindEl = $('assetKind');
      var nameEl = $('assetName');
      var amountEl = $('assetAmount');
      var ownerEl = $('assetOwner');
      var memoEl = $('assetMemo');

      var name = nameEl ? String(nameEl.value || '').trim().slice(0, 30) : '';
      if (!name) {
        api.toast('항목명을 적어 주세요 (예: 신한 주거래우대 적금)', 'warn');
        if (nameEl) nameEl.focus();
        return;
      }
      var amount = num(digitsOf(amountEl ? amountEl.value : ''));
      if (!amount) {
        api.toast('금액을 적어 주세요 💰', 'warn');
        if (amountEl) amountEl.focus();
        return;
      }

      var item = {
        id: state.assetEditingId || newId('asset'),
        kind: 'asset',
        type: state.assetType === 'debt' ? 'debt' : 'asset',
        subKind: kindEl ? kindEl.value : 'etc',
        name: name,
        amount: amount,
        owner: ownerEl ? String(ownerEl.value || '').trim().slice(0, 12) : '',
        memo: memoEl ? String(memoEl.value || '').trim().slice(0, 40) : '',
        createdAt: Date.now(),
        updatedAt: Date.now()
      };

      var editing = state.assetEditingId;
      if (editing) {
        var prev = assetList().filter(function (it) { return it.id === editing; })[0];
        if (prev && prev.createdAt) item.createdAt = prev.createdAt;
      }

      api.save(item).then(function () {
        api.toast(editing ? '항목을 고쳤어요 ✏️' : '항목을 추가했어요 💎', 'good');
        resetAssetForm(true);
        render();
      }).catch(function (err) {
        api.toast(err && err.message ? err.message : '저장하지 못했어요.', 'warn');
      });
    }

    function deleteAsset(id) {
      var item = assetList().filter(function (it) { return it.id === id; })[0];
      if (!item) return;
      var kind = categoryOf(item.type === 'debt' ? DEBT_KINDS : ASSET_KINDS, subKindOf(item));
      api.ask({
        title: '항목을 지울까요?',
        text: (item.name || '') + ' · ' + kind.label + ' · ' + won(item.amount),
        okText: '지우기',
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        api.remove(id).then(function () {
          api.toast('항목을 지웠어요.', '');
          render();
        }).catch(function () { api.toast('지우지 못했어요.', 'warn'); });
      });
    }

    /* ─────────────────────────── 이벤트 ─────────────────────────── */

    function onSegClick(containerId, attr, handler) {
      var host = $(containerId);
      if (!host) return;
      host.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-' + attr + ']');
        if (!btn) return;
        handler(btn.getAttribute('data-' + attr));
      });
    }

    function bind() {
      if (state.bound) return;
      state.bound = true;

      var prev = $('ledgerPrevMonth');
      if (prev) prev.addEventListener('click', function () { state.month = shiftMonthKey(state.month, -1); render(); });
      var next = $('ledgerNextMonth');
      if (next) next.addEventListener('click', function () { state.month = shiftMonthKey(state.month, 1); render(); });
      var today = $('ledgerTodayBtn');
      if (today) today.addEventListener('click', function () { state.month = currentMonthKey(); render(); });

      onSegClick('ledgerTypeToggle', 'type', function (type) {
        if (state.type === type) return;
        state.type = type === 'income' ? 'income' : 'expense';
        renderCategoryOptions(true);
        renderTypeToggle();
      });

      onSegClick('ledgerFilter', 'filter', function (filter) {
        state.filter = filter;
        Array.prototype.forEach.call(document.querySelectorAll('#ledgerFilter .seg-btn'), function (btn) {
          btn.classList.toggle('is-active', btn.getAttribute('data-filter') === filter);
        });
        render();
      });

      var form = $('ledgerForm');
      if (form) {
        form.addEventListener('submit', function (ev) { ev.preventDefault(); submitLedger(); });
      }
      var amount = $('ledgerAmount');
      if (amount) {
        amount.addEventListener('input', function () {
          var pos = amount.value.length;
          amount.value = withComma(amount.value);
          if (pos !== amount.value.length) {
            try { amount.setSelectionRange(amount.value.length, amount.value.length); } catch (e) { /* noop */ }
          }
        });
      }
      var cancel = $('ledgerCancelEdit');
      if (cancel) cancel.addEventListener('click', function () { resetLedgerForm(true); });

      var list = $('ledgerList');
      if (list) {
        list.addEventListener('click', function (ev) {
          var btn = ev.target.closest('[data-act]');
          var row = ev.target.closest('.entry-row');
          if (!btn || !row) return;
          var id = row.getAttribute('data-id');
          if (btn.getAttribute('data-act') === 'edit') startEditLedger(id);
          if (btn.getAttribute('data-act') === 'del') deleteLedger(id);
        });
      }

      onSegClick('assetTypeToggle', 'type', function (type) {
        if (state.assetType === type) return;
        state.assetType = type === 'debt' ? 'debt' : 'asset';
        renderAssetKinds(true);
        renderAssetTypeToggle();
      });

      var assetForm = $('assetForm');
      if (assetForm) {
        assetForm.addEventListener('submit', function (ev) { ev.preventDefault(); submitAsset(); });
      }
      var assetAmount = $('assetAmount');
      if (assetAmount) {
        assetAmount.addEventListener('input', function () {
          var pos = assetAmount.value.length;
          assetAmount.value = withComma(assetAmount.value);
          if (pos !== assetAmount.value.length) {
            try { assetAmount.setSelectionRange(assetAmount.value.length, assetAmount.value.length); } catch (e) { /* noop */ }
          }
        });
      }
      var assetCancel = $('assetCancelEdit');
      if (assetCancel) assetCancel.addEventListener('click', function () { resetAssetForm(true); });

      var assetRows = $('assetList');
      if (assetRows) {
        assetRows.addEventListener('click', function (ev) {
          var btn = ev.target.closest('[data-act]');
          var row = ev.target.closest('.asset-row');
          if (!btn || !row) return;
          var id = row.getAttribute('data-id');
          if (btn.getAttribute('data-act') === 'edit') startEditAsset(id);
          if (btn.getAttribute('data-act') === 'del') deleteAsset(id);
        });
      }

      var date = $('ledgerDate');
      if (date && !date.value) date.value = todayISO();
      var owner = $('assetOwner');
      if (owner && !owner.value) owner.value = '공동';
    }

    bind();

    return {
      render: render,
      reset: function () { resetLedgerForm(true); resetAssetForm(true); }
    };
  }

  global.JointOfficeFinance = {
    create: create,
    monthLabel: monthLabel,
    money: money
  };
})(window);
