/* =========================================================
   부가세 10초 계산기 — app.js
   순수 브라우저 계산. 서버 전송·개인정보 수집 없음.
   기준(2026-12-31 확인, 2027-01-01 시행):
   · 부가가치세법 제61조·제63조·제69조·제46조, 시행령 제109조·제111조
   · 간이과세 기준: 직전 연도 공급대가 1억 400만 원 미만
   · 납부면제: 해당 과세기간 공급대가 4,800만 원 미만
   · 부가가치율: 15 / 20 / 25 / 30 / 40%
   · 매입세액 공제: 매입 공급대가 × 0.5%
   · 카드 발행세액공제: 2027년 귀속 1%·연 500만 원 / 2026년 귀속 1.3%·연 1,000만 원
   ========================================================= */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var SITE_URL = 'https://ss08089787-netizen.github.io/vat-check-2027/';
  var EXEMPT_LIMIT = 48000000;   // 납부면제: 4,800만 원 미만
  var SIMPLE_LIMIT = 104000000;  // 간이과세 기준: 1억 400만 원 미만
  var METER_MAX = 120000000;      // 미터 눈금 최대
  var STORE_KEY = 'vat10-theme';

  var INDUSTRIES = {
    retail:  { name: '소매업·음식점업', rate: 0.15 },
    mfg:     { name: '제조업·농림어업·소화물 전문 운송업', rate: 0.20 },
    lodging: { name: '숙박업', rate: 0.25 },
    build:   { name: '건설업·운수·창고업·정보통신업', rate: 0.30 },
    other:   { name: '그 밖의 서비스업', rate: 0.30 },
    high:    { name: '금융·보험·전문·과학·기술·사업지원·임대·부동산임대업', rate: 0.40 }
  };

  var CHECK_RISK = {
    c1: { title: '정산금을 매출로 신고할 위험', text: '정산금은 수수료·광고비가 빠진 뒤 금액이에요. 그대로 신고하면 매출이 그만큼 적게 잡혀요.' },
    c2: { title: '수수료·광고비를 매출에서 차감할 위험', text: '수수료·광고비는 매출 차감 항목이 아니에요. 신고 매출은 총매출 기준으로 잡고, 수수료·광고비는 세금계산서 등 매입으로 따로 정리해요.' },
    c3: { title: '환불·반품 시기 처리 위험', text: '반품으로 환입된 재화는 공급가액에서 빠져요. 12월 판매·1월 환불이면 환불일이 속한 과세기간에서 차감해요.' },
    c4: { title: '배송비 매출 누락 위험', text: '고객이 결제한 배송비는 재화의 대가에 포함돼 매출이에요.' },
    c5: { title: '매입세액 공제 누락 위험', text: '세금계산서·카드매출전표 등으로 받은 매입 공급대가의 0.5%를 납부세액에서 공제해요.' },
    c6: { title: '카드 발행세액공제 누락 위험', text: '영수증 발급 대상 소비자 상대 업종은 카드·현금영수증 발행액의 1%(2027년 귀속, 연 500만 원 한도)를 공제해요.' }
  };
  var CHECK_KEYS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'];

  /* ---------- 클릭 경로 구분(개인정보 수집 0 · 서버 전송 없음) ----------
     유입 링크에 ?ref=thread_0103 같은 값을 붙이면 CTA(크몽) 링크에
     utm_source / utm_medium / utm_campaign / utm_content 가 붙는다.
     값은 이 브라우저의 sessionStorage에만 임시로 남기고 어디로도 보내지 않는다. */
  var ATTR_KEY = 'vat10-attr-v1';
  var ATTR_CAMPAIGN = 'vat_check_2027';
  var REF_MAP = {
    thread_0103: { source: 'threads', medium: 'thread_0103' },
    threads:     { source: 'threads', medium: 'organic' },
    threads_bio: { source: 'threads', medium: 'bio' },
    kin:         { source: 'naver_kin', medium: 'answer' },
    kin_0103:    { source: 'naver_kin', medium: 'answer_0103' }
  };

  function cleanParam(v, max) {
    if (!v) return '';
    v = String(v).trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
    return v.slice(0, max || 40);
  }

  function readAttrFromUrl() {
    var q = null;
    try { q = new URLSearchParams(window.location.search); } catch (e) { q = null; }
    if (!q) return null;
    var ref = cleanParam(q.get('ref'), 40);
    var us = cleanParam(q.get('utm_source'), 40);
    var um = cleanParam(q.get('utm_medium'), 40);
    var uc = cleanParam(q.get('utm_campaign'), 40);
    if (!ref && !us && !um && !uc) return null;
    var mapped = ref && REF_MAP[ref] ? REF_MAP[ref] : null;
    return {
      ref: ref,
      source: us || (mapped ? mapped.source : (ref || 'direct')),
      medium: um || (mapped ? mapped.medium : (ref ? 'referral' : 'organic')),
      campaign: uc || ATTR_CAMPAIGN
    };
  }

  function loadAttr() {
    var fresh = readAttrFromUrl();
    if (fresh) {
      try { sessionStorage.setItem(ATTR_KEY, JSON.stringify(fresh)); } catch (e) { /* noop */ }
      return fresh;
    }
    try {
      var saved = JSON.parse(sessionStorage.getItem(ATTR_KEY) || 'null');
      if (saved && (saved.ref || saved.source)) return saved;
    } catch (e) { /* noop */ }
    return { ref: '', source: 'direct', medium: 'organic', campaign: ATTR_CAMPAIGN };
  }

  function applyCtaAttribution() {
    var attr = loadAttr();
    $$('a[data-cta]').forEach(function (a) {
      var id = cleanParam(a.getAttribute('data-cta'), 20);
      var place = cleanParam(a.getAttribute('data-cta-place'), 20) || 'cta';
      if (!id) return;
      a.href = 'https://kmong.com/gig/' + id +
        '?utm_source=' + encodeURIComponent(attr.source) +
        '&utm_medium=' + encodeURIComponent(attr.medium) +
        '&utm_campaign=' + encodeURIComponent(attr.campaign) +
        '&utm_content=' + encodeURIComponent(id + '_' + place);
      a.setAttribute('data-cta-ref', attr.ref || 'direct');
    });
    document.documentElement.setAttribute('data-cta-ref', attr.ref || 'direct');
    document.documentElement.setAttribute('data-cta-source', attr.source);
  }

  /* ---------- formatting ---------- */
  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function won(n) { return fmt(n) + '원'; }
  function pct(ratio, digits) {
    if (digits === undefined) digits = 1;
    var v = (ratio * 100).toFixed(digits);
    if (v.indexOf('.') !== -1) v = v.replace(/0+$/, '').replace(/\.$/, '');
    return v + '%';
  }

  /* ---------- amount inputs ---------- */
  function formatAmountInput(input) {
    var raw = input.value;
    var caret = input.selectionStart;
    if (caret === null || caret === undefined) caret = raw.length;
    var digitsBefore = raw.slice(0, caret).replace(/[^\d]/g, '').length;

    var digits = raw.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '').slice(0, 11);
    input.dataset.value = digits;
    var formatted = digits ? Number(digits).toLocaleString('ko-KR') : '';
    input.value = formatted;

    if (document.activeElement === input) {
      var seen = 0, pos = formatted.length;
      if (digitsBefore === 0) {
        pos = 0;
      } else {
        for (var i = 0; i < formatted.length; i++) {
          if (formatted.charCodeAt(i) >= 48 && formatted.charCodeAt(i) <= 57) seen++;
          if (seen >= digitsBefore) { pos = i + 1; break; }
        }
      }
      try { input.setSelectionRange(pos, pos); } catch (e) { /* noop */ }
    }
  }

  function setupAmount(input) {
    if (!input) return;
    input.dataset.value = '';
    input.addEventListener('input', function () { formatAmountInput(input); });
    input.addEventListener('blur', function () { formatAmountInput(input); });
    input.setAmount = function (n) {
      var v = Math.max(0, Math.round(Number(n) || 0));
      var digits = v ? String(v).slice(0, 11) : '';
      input.dataset.value = digits;
      input.value = digits ? v.toLocaleString('ko-KR') : '';
    };
    input.getAmount = function () { return Number(input.dataset.value || 0); };
  }

  /* ---------- theme ---------- */
  var themeToggle = $('#themeToggle');
  function updateThemeBtn() {
    if (!themeToggle) return;
    var dark = document.documentElement.dataset.theme === 'dark';
    themeToggle.setAttribute('aria-label', dark ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기');
    themeToggle.setAttribute('title', dark ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기');
  }
  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem(STORE_KEY); } catch (e) { saved = null; }
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme = (saved === 'dark' || saved === 'light') ? saved : (prefersDark ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
    updateThemeBtn();
    if (themeToggle) {
      themeToggle.addEventListener('click', function () {
        var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem(STORE_KEY, next); } catch (e) { /* noop */ }
        updateThemeBtn();
      });
    }
  }

  /* ---------- tabs ---------- */
  var tabCalc = $('#tab-calc');
  var tabCheck = $('#tab-check');
  var panelCalc = $('#panel-calc');
  var panelCheck = $('#panel-check');
  function selectTab(index) {
    var tabs = [tabCalc, tabCheck];
    var panels = [panelCalc, panelCheck];
    tabs.forEach(function (t, i) {
      if (!t) return;
      var on = i === index;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      if (panels[i]) panels[i].hidden = !on;
    });
  }
  function initTabs() {
    var tabs = [tabCalc, tabCheck];
    tabs.forEach(function (t, i) {
      if (!t) return;
      t.addEventListener('click', function () { selectTab(i); });
      t.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          var next = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
          selectTab(next);
          tabs[next].focus();
        }
      });
    });
  }

  /* =========================================================
     TAB 1 — 간이과세자 부가세 계산
     ========================================================= */
  var els = {
    revenue: $('#revenue'),
    industry: $('#industry'),
    purchase: $('#purchase'),
    card: $('#card'),
    yearPill: $('#yearPill'),
    verdictBadge: $('#verdictBadge'),
    payable: $('#payable'),
    resultSub: $('#resultSub'),
    meter: $('#meter'),
    meterKnob: $('#meterKnob'),
    bRevenue: $('#bRevenue'),
    bGrossLabel: $('#bGrossLabel'),
    bGross: $('#bGross'),
    bPurchaseLabel: $('#bPurchaseLabel'),
    bPurchase: $('#bPurchase'),
    bCardLabel: $('#bCardLabel'),
    bCard: $('#bCard'),
    bCalc: $('#bCalc'),
    bExemptRow: $('#bExemptRow'),
    bExempt: $('#bExempt'),
    bEff: $('#bEff'),
    bPayable: $('#bPayable'),
    boundaryHint: $('#boundaryHint'),
    copyBtn: $('#copyBtn'),
    copyMsg: $('#copyMsg'),
    resultCta: $('#resultCta')
  };

  var lastCalc = null;

  function computeVat(revenue, rate, purchase, card, year) {
    var gross = revenue * rate * 0.10;
    var purchaseCreditRaw = purchase * 0.005;
    var cardRate = (year === 2026) ? 0.013 : 0.01;
    var cardCap = (year === 2026) ? 10000000 : 5000000;
    var cardCreditRaw = card * cardRate;
    var cardCreditCapped = Math.min(cardCreditRaw, cardCap);

    // 공제 합계는 산출세액을 넘지 않음(환급 없음) — 부가가치세법 제63조 제6항
    var remain = gross;
    var purchaseCredit = Math.min(purchaseCreditRaw, remain); remain -= purchaseCredit;
    var cardCredit = Math.min(cardCreditCapped, remain);

    var netCalc = Math.max(0, gross - purchaseCredit - cardCredit);
    var exempt = revenue < EXEMPT_LIMIT;
    var payable = exempt ? 0 : netCalc;
    var zone = revenue < EXEMPT_LIMIT ? 'exempt' : (revenue < SIMPLE_LIMIT ? 'normal' : 'warn');

    return {
      gross: gross,
      purchaseCredit: purchaseCredit,
      cardRate: cardRate,
      cardCap: cardCap,
      cardCreditRaw: cardCreditRaw,
      cardCredit: cardCredit,
      netCalc: netCalc,
      exempt: exempt,
      payable: payable,
      zone: zone
    };
  }

  function getSelectedYear() {
    var checked = $('input[name="year"]:checked');
    return checked ? Number(checked.value) : 2027;
  }

  function resetCalc() {
    els.verdictBadge.textContent = '입력 대기';
    els.verdictBadge.className = 'badge badge-idle';
    els.payable.textContent = '—';
    els.payable.className = 'result-amount is-idle';
    els.resultSub.textContent = '연 매출(공급대가)을 입력하면 바로 계산돼요.';
    els.meter.hidden = true;
    ['bRevenue', 'bGross', 'bPurchase', 'bCard', 'bCalc', 'bEff', 'bPayable', 'bExempt']
      .forEach(function (id) { els[id].textContent = '—'; });
    els.bGrossLabel.textContent = '공제 전 산출세액';
    els.bPurchaseLabel.textContent = '매입세액 공제 (0.5%)';
    els.bCardLabel.textContent = '카드 발행세액공제 (1%)';
    els.bExemptRow.hidden = true;
    els.boundaryHint.hidden = true;
    if (els.resultCta) els.resultCta.hidden = true;
    lastCalc = null;
  }

  function setHint(tone, text) {
    if (!tone || !text) { els.boundaryHint.hidden = true; return; }
    els.boundaryHint.hidden = false;
    els.boundaryHint.className = 'hintbox ' + tone;
    els.boundaryHint.textContent = text;
  }

  function recalcCalc() {
    if (!els.revenue) return;
    var revenue = els.revenue.getAmount();
    var ind = INDUSTRIES[els.industry.value] || INDUSTRIES.retail;
    var rate = ind.rate;
    var purchase = els.purchase.getAmount();
    var card = els.card.getAmount();
    var year = getSelectedYear();
    var nextYear = year + 1;

    els.yearPill.textContent = year + '년 귀속';

    if (!revenue) { resetCalc(); return; }

    var c = computeVat(revenue, rate, purchase, card, year);
    var ratePct = Math.round(rate * 100);
    var cardRatePct = (year === 2026) ? '1.3%' : '1%';
    var capText = (year === 2026) ? '1,000만' : '500만';

    lastCalc = {
      revenue: revenue, ind: ind, rate: rate, purchase: purchase, card: card,
      year: year, gross: c.gross, purchaseCredit: c.purchaseCredit, cardRate: c.cardRate,
      cardCap: c.cardCap, cardCredit: c.cardCredit, netCalc: c.netCalc,
      exempt: c.exempt, payable: c.payable, zone: c.zone
    };

    /* --- badge / amount / sub --- */
    els.payable.className = 'result-amount';
    if (c.zone === 'exempt') {
      els.verdictBadge.textContent = '납부면제 구간';
      els.verdictBadge.className = 'badge badge-good';
      els.payable.textContent = '0원';
      els.payable.classList.add('is-exempt');
      els.resultSub.textContent = '공급대가가 4,800만 원 미만이라 납부의무가 면제돼요. 면제 전 계산 세액은 ' + won(c.netCalc) + ' (가산세는 별도)';
    } else if (c.zone === 'normal') {
      els.verdictBadge.textContent = '일반 간이과세';
      els.verdictBadge.className = 'badge badge-normal';
      els.payable.textContent = won(c.payable);
      els.resultSub.textContent = '실효세율 ' + pct(c.payable / revenue, 2) + ' · ' + year + '년 귀속 신고·납부는 ' + nextYear + '년 1월 25일까지';
    } else {
      els.verdictBadge.textContent = '일반과세 전환 주의';
      els.verdictBadge.className = 'badge badge-warn';
      els.payable.textContent = won(c.payable);
      els.payable.classList.add('is-warn');
      els.resultSub.textContent = year + '년 공급대가가 1억 400만 원 이상 — ' + nextYear + '년 7월 1일부터 일반과세자로 전환돼요. ' + year + '년 귀속 신고는 간이과세로 해요.';
    }

    /* --- meter --- */
    var pos = Math.max(0, Math.min(1, revenue / METER_MAX)) * 100;
    els.meter.hidden = false;
    els.meter.className = 'meter ' + c.zone;
    els.meterKnob.style.left = pos.toFixed(2) + '%';

    /* --- breakdown --- */
    els.bRevenue.textContent = won(revenue);
    els.bGrossLabel.textContent = '공제 전 산출세액 (' + ratePct + '% × 10%)';
    els.bGross.textContent = won(c.gross);
    els.bPurchaseLabel.textContent = '매입세액 공제 (매입 × 0.5%)';
    els.bPurchase.textContent = c.purchaseCredit > 0 ? '−' + won(c.purchaseCredit) : '0원';
    els.bCardLabel.textContent = '카드 발행세액공제 (' + cardRatePct + ', 한도 ' + capText + ')';
    els.bCard.textContent = c.cardCredit > 0 ? '−' + won(c.cardCredit) : '0원';
    els.bCalc.textContent = won(c.netCalc);
    els.bExemptRow.hidden = !c.exempt;
    els.bExempt.textContent = c.exempt ? '−' + won(c.netCalc) : '—';
    els.bEff.textContent = pct(c.payable / revenue, 2);
    els.bPayable.textContent = won(c.payable);

    /* --- boundary hint --- */
    var hintTone = null, hintText = null;
    if (c.zone === 'exempt') {
      var gap = EXEMPT_LIMIT - revenue;
      if (gap <= 5000000) {
        var atLimit = computeVat(EXEMPT_LIMIT, rate, purchase, card, year);
        hintTone = 'good';
        hintText = '4,800만 원까지 ' + won(gap) + ' 남았어요. 이 선을 넘으면 면제가 끝나 ' + won(atLimit.netCalc) + '을 내게 돼요.';
      }
    } else if (c.zone === 'normal') {
      var over = revenue - EXEMPT_LIMIT;
      var gapTop = SIMPLE_LIMIT - revenue;
      if (over === 0) {
        hintTone = 'warn';
        hintText = '정확히 4,800만 원이에요. 1원이라도 적으면 0원이지만, 4,800만 원부터는 납부 대상이에요 (' + won(c.netCalc) + ').';
      } else if (over < 1000000) {
        hintTone = 'warn';
        hintText = '4,800만 원을 ' + won(over) + ' 넘겼어요. 4,800만 원 미만이면 0원이지만, 지금은 ' + won(c.netCalc) + '을 내요.';
      } else if (gapTop <= 5000000) {
        hintTone = 'warn';
        hintText = '1억 400만 원까지 ' + won(gapTop) + ' 남았어요. 넘으면 ' + nextYear + '년 7월 1일부터 일반과세자로 전환돼요.';
      }
    } else {
      var overTop = revenue - SIMPLE_LIMIT;
      hintTone = 'warn';
      if (overTop === 0) {
        hintText = '정확히 1억 400만 원이에요. 이 금액 이상이면 ' + nextYear + '년 7월 1일부터 일반과세자로 전환돼요 (' + year + '년 귀속 신고는 간이과세).';
      } else if (overTop < 1000000) {
        hintText = '1억 400만 원을 ' + won(overTop) + ' 넘겼어요. ' + nextYear + '년 7월 1일부터 일반과세자로 전환돼요 (' + year + '년 귀속 신고는 간이과세).';
      } else {
        hintText = nextYear + '년 7월 1일부터 일반과세자로 전환돼요. 일반과세는 공급가액 × 10% − 매입세액으로 계산해요.';
      }
    }
    setHint(hintTone, hintText);
    if (els.resultCta) els.resultCta.hidden = false;
  }

  /* ---------- copy result ---------- */
  function buildCopyText() {
    if (!lastCalc) return null;
    var c = lastCalc;
    var verdict = c.zone === 'exempt' ? '납부면제 구간 (납부의무 면제)'
      : (c.zone === 'normal' ? '일반 간이과세' : '일반과세 전환 주의 (' + (c.year + 1) + '년 7월 1일 전환)');
    var lines = [
      '[2027 간이과세자 부가세 10초 계산기]',
      c.year + '년 귀속 · ' + c.ind.name + ' (부가가치율 ' + Math.round(c.rate * 100) + '%)',
      '· 연 매출(공급대가): ' + won(c.revenue),
      '· 판정: ' + verdict,
      '· 공제 전 산출세액: ' + won(c.gross),
      '· 매입세액 공제: ' + (c.purchaseCredit > 0 ? '−' + won(c.purchaseCredit) : '0원'),
      '· 카드 발행세액공제: ' + (c.cardCredit > 0 ? '−' + won(c.cardCredit) : '0원'),
      c.exempt ? '· 납부면제(4,800만 원 미만): −' + won(c.netCalc) : null,
      '· 예상 납부세액: ' + won(c.payable) + ' (실효세율 ' + pct(c.payable / c.revenue, 2) + ')',
      '· 참고용 계산 · 세무 자문 아님',
      SITE_URL
    ].filter(Boolean);
    return lines.join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  /* =========================================================
     TAB 2 — 정산 누수 체크
     ========================================================= */
  var chk = {
    total: $('#total'),
    settlement: $('#settlement'),
    refund: $('#refund'),
    ad: $('#ad'),
    shipping: $('#shipping'),
    scoreRing: $('#scoreRing'),
    scoreNum: $('#scoreNum'),
    scoreTitle: $('#scoreTitle'),
    scoreSub: $('#scoreSub'),
    scoreComp: $('#scoreComp'),
    leakBanner: $('#leakBanner'),
    waterfall: $('#waterfall'),
    wfBar: $('#wfBar'),
    wfLegend: $('#wfLegend'),
    numDiag: $('#numDiag'),
    dDeclared: $('#dDeclared'),
    dSettlement: $('#dSettlement'),
    dGap: $('#dGap'),
    dFees: $('#dFees'),
    dFeeRate: $('#dFeeRate'),
    shippingRow: $('#shippingRow'),
    dShipping: $('#dShipping'),
    sendToCalc: $('#sendToCalc'),
    riskList: $('#riskList'),
    riskCount: $('#riskCount')
  };

  var lastCheck = null;

  function renderRiskList(items, goodItems) {
    var html = '';
    items.forEach(function (it, i) {
      html += '<li class="risk-item risk-' + it.level + '"><span class="risk-no" aria-hidden="true">' + (i + 1) + '</span><div><strong>' + it.title + '</strong><p>' + it.text + '</p></div></li>';
    });
    if (!items.length) {
      if (goodItems && goodItems.length) {
        goodItems.forEach(function (it) {
          html += '<li class="risk-item risk-good"><span class="risk-no" aria-hidden="true">✓</span><div><strong>' + it.title + '</strong><p>' + it.text + '</p></div></li>';
        });
      } else {
        html += '<li class="risk-empty">위험 항목이 없어요.</li>';
      }
    }
    chk.riskList.innerHTML = html;
  }

  function resetCheck() {
    chk.scoreRing.style.setProperty('--p', 0);
    chk.scoreRing.className = 'score-ring';
    chk.scoreNum.textContent = '—';
    chk.scoreTitle.textContent = '숫자를 넣거나 체크하면 진단이 시작돼요';
    chk.scoreSub.textContent = '체크리스트 6개와 정산 숫자 5개로 누수 위험을 계산해요.';
    chk.scoreComp.textContent = '';
    chk.leakBanner.hidden = true;
    chk.waterfall.hidden = true;
    chk.numDiag.hidden = true;
    chk.sendToCalc.hidden = true;
    chk.riskCount.textContent = '';
    chk.riskList.innerHTML = '<li class="risk-empty">체크리스트를 확인하면 위험 항목이 여기에 표시돼요.</li>';
    lastCheck = null;
  }

  function recalcCheck() {
    if (!chk.total) return;
    var total = chk.total.getAmount();
    var settlement = chk.settlement.getAmount();
    var refund = chk.refund.getAmount();
    var ad = chk.ad.getAmount();
    var shipping = chk.shipping.getAmount();
    var checkedKeys = $$('input[name="chk"]:checked').map(function (i) { return i.value; });
    var checkedCount = checkedKeys.length;
    var anyInput = total > 0 || settlement > 0 || refund > 0 || ad > 0 || shipping > 0 || checkedCount > 0;

    if (!anyInput) { resetCheck(); return; }

    var hasNums = total > 0 && settlement > 0;
    var declared = null, gap = null, fees = null, feeRate = null, under = null;
    var numeric = [];

    if (hasNums) {
      declared = Math.max(0, total - refund);
      gap = declared - settlement;                 // 광고비 + 플랫폼 수수료
      fees = total - refund - ad - settlement;      // 역산 플랫폼 수수료(결제수수료 포함)
      feeRate = fees / total;
      under = Math.max(0, gap);

      if (fees < 0) {
        numeric.push({
          level: 'bad',
          title: '정산금이 총매출 − 환불 − 광고비보다 커요',
          text: '차액이 ' + won(-fees) + '이에요. 환불·광고비를 빼지 않았거나, 배송비·다른 기간 정산이 섞였는지 확인하세요.'
        });
      } else if (feeRate > 0.25) {
        numeric.push({
          level: 'warn',
          title: '역산 차감률이 ' + pct(feeRate) + '로 높아요',
          text: '플랫폼 수수료·결제수수료로 보기엔 커요. 광고비·쿠폰·반품이 정산에서 어떻게 빠졌는지 항목을 나눠 확인하세요.'
        });
      } else {
        numeric.push({
          level: 'good',
          title: '정산 차액 ' + won(fees) + '은 설명 가능한 범위예요',
          text: '총매출의 ' + pct(feeRate) + ' — 플랫폼 수수료·결제수수료로 보면 무리 없는 수준이에요.'
        });
      }
    }

    if (shipping > 0 && total > 0 && shipping > total) {
      numeric.push({
        level: 'bad',
        title: '배송비가 총매출보다 커요',
        text: '배송비 ' + won(shipping) + '은 총매출에 포함된 금액이어야 해요. 입력값을 확인하세요.'
      });
    }

    var numericBad = numeric.filter(function (n) { return n.level === 'bad'; });
    var numericWarn = numeric.filter(function (n) { return n.level === 'warn'; });
    var numericGood = numeric.filter(function (n) { return n.level === 'good'; });

    /* --- score --- */
    var checklistScore = Math.round((checkedCount / 6) * 70);
    var numScore = 0;
    if (hasNums) {
      if (numericBad.length) numScore = 6;
      else if (numericWarn.length) numScore = 18;
      else numScore = 30;
    }
    var score = Math.min(100, checklistScore + numScore);

    chk.scoreRing.style.setProperty('--p', score);
    chk.scoreRing.className = 'score-ring ' + (score >= 85 ? 'good' : (score >= 55 ? 'mid' : 'bad'));
    chk.scoreNum.textContent = String(score);

    /* --- risk items --- */
    var riskItems = [];
    numericBad.forEach(function (n) { riskItems.push(n); });
    numericWarn.forEach(function (n) { riskItems.push(n); });
    CHECK_KEYS.forEach(function (k) {
      if (checkedKeys.indexOf(k) === -1) {
        riskItems.push({ level: 'warn', title: CHECK_RISK[k].title, text: CHECK_RISK[k].text });
      }
    });

    chk.riskCount.textContent = riskItems.length ? '(' + riskItems.length + '개)' : '(없음)';
    renderRiskList(riskItems, numericGood);

    /* --- titles --- */
    if (score >= 85) {
      chk.scoreTitle.textContent = '누수 없음 — 그대로 신고 준비 OK';
      chk.scoreSub.textContent = riskItems.length ? '남은 항목 ' + riskItems.length + '개만 확인하면 돼요.' : '체크리스트와 정산 숫자 모두 깔끔해요.';
    } else if (score >= 55) {
      chk.scoreTitle.textContent = '주의 — 위험 항목 ' + riskItems.length + '개 확인 필요';
      chk.scoreSub.textContent = '아래 위험 항목을 하나씩 정리하면 누수를 막을 수 있어요.';
    } else {
      chk.scoreTitle.textContent = '위험 — 누수 가능성이 커요';
      chk.scoreSub.textContent = '매출이 적게 잡히거나 이중 계상될 수 있어요. 아래 항목부터 확인하세요.';
    }
    chk.scoreComp.textContent = '체크리스트 ' + checkedCount + '/6 확인 · 정산 대조 ' + (hasNums ? '반영됨' : '숫자 미입력(최대 70점)');

    /* --- leak banner --- */
    if (hasNums && gap > 0) {
      chk.leakBanner.hidden = false;
      chk.leakBanner.innerHTML = '정산금을 그대로 매출로 신고하면 매출이 <strong>' + won(gap) + '</strong> 적게 잡혀요. 신고 매출(공급대가)은 ' + won(declared) + ', 정산금은 ' + won(settlement) + '이에요.';
    } else if (hasNums && gap <= 0) {
      chk.leakBanner.hidden = false;
      chk.leakBanner.innerHTML = '정산금이 신고 매출(' + won(declared) + ')보다 작지 않아요. 입력값(환불·광고비·기간)을 확인하세요.';
    } else {
      chk.leakBanner.hidden = true;
    }

    /* --- waterfall --- */
    if (hasNums) {
      var segs = [
        { key: 'settle', label: '정산금', value: settlement },
        { key: 'ad', label: '광고비', value: ad },
        { key: 'refund', label: '환불·반품', value: refund },
        { key: 'fee', label: '수수료 역산', value: Math.max(0, fees) }
      ].filter(function (s) { return s.value > 0; });
      var sum = segs.reduce(function (a, s) { return a + s.value; }, 0) || 1;
      chk.wfBar.innerHTML = segs.map(function (s) {
        return '<span class="wf-seg ' + s.key + '" style="width:' + (s.value / sum * 100).toFixed(2) + '%" title="' + s.label + ' ' + won(s.value) + '"></span>';
      }).join('');
      chk.wfLegend.innerHTML = segs.map(function (s) {
        return '<li><span class="wf-dot ' + s.key + '"></span>' + s.label + ' ' + won(s.value) + '</li>';
      }).join('');
      chk.waterfall.hidden = false;

      /* --- numeric breakdown --- */
      chk.numDiag.hidden = false;
      chk.dDeclared.textContent = won(declared);
      chk.dSettlement.textContent = won(settlement);
      chk.dGap.textContent = (gap >= 0 ? '' : '−') + won(Math.abs(gap));
      chk.dFees.textContent = (fees >= 0 ? '' : '−') + won(Math.abs(fees));
      chk.dFeeRate.textContent = pct(feeRate);

      if (shipping > 0) {
        chk.shippingRow.hidden = false;
        chk.dShipping.textContent = won(shipping);
      } else if (chk.shippingRow) {
        chk.shippingRow.hidden = true;
      }

      chk.sendToCalc.hidden = !(declared > 0);
      chk.sendToCalc.textContent = '이 신고 매출 ' + won(declared) + '을 부가세 계산기에 넣기';
    } else {
      chk.waterfall.hidden = true;
      chk.numDiag.hidden = true;
      chk.sendToCalc.hidden = true;
    }

    lastCheck = { total: total, settlement: settlement, refund: refund, ad: ad, shipping: shipping, declared: declared, hasNums: hasNums };
  }

  /* =========================================================
     INIT
     ========================================================= */
  function init() {
    initTheme();
    initTabs();
    applyCtaAttribution();

    setupAmount(els.revenue);
    setupAmount(els.purchase);
    setupAmount(els.card);
    setupAmount(chk.total);
    setupAmount(chk.settlement);
    setupAmount(chk.refund);
    setupAmount(chk.ad);
    setupAmount(chk.shipping);

    // chips
    $$('.chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = $('#' + btn.dataset.target);
        if (!target || !target.setAmount) return;
        target.setAmount(Number(btn.dataset.value));
        if (btn.dataset.target === 'revenue') recalcCalc();
      });
    });

    // calc listeners
    ['revenue', 'purchase', 'card'].forEach(function (key) {
      els[key].addEventListener('input', recalcCalc);
    });
    if (els.industry) els.industry.addEventListener('change', recalcCalc);
    $$('input[name="year"]').forEach(function (r) { r.addEventListener('change', recalcCalc); });

    // check listeners
    ['total', 'settlement', 'refund', 'ad', 'shipping'].forEach(function (key) {
      chk[key].addEventListener('input', recalcCheck);
    });
    $$('input[name="chk"]').forEach(function (c) { c.addEventListener('change', recalcCheck); });

    // copy
    if (els.copyBtn) {
      els.copyBtn.addEventListener('click', function () {
        var text = buildCopyText();
        if (!text) {
          els.copyMsg.style.color = 'var(--muted)';
          els.copyMsg.textContent = '먼저 연 매출을 입력해 주세요.';
          return;
        }
        copyText(text).then(function (ok) {
          if (ok) {
            els.copyMsg.style.color = 'var(--good)';
            els.copyMsg.textContent = '복사됐어요. 카카오톡·메모장에 붙여넣기 하세요.';
            var prev = els.copyBtn.textContent;
            els.copyBtn.textContent = '복사됨 ✓';
            setTimeout(function () { els.copyBtn.textContent = prev; }, 1800);
          } else {
            els.copyMsg.style.color = 'var(--bad)';
            els.copyMsg.textContent = '복사가 안 됐어요. 결과를 길게 눌러 직접 복사해 주세요.';
          }
        });
      });
    }

    // send to calc
    if (chk.sendToCalc) {
      chk.sendToCalc.addEventListener('click', function () {
        if (!lastCheck || !lastCheck.hasNums || !(lastCheck.declared > 0)) return;
        els.revenue.setAmount(lastCheck.declared);
        selectTab(0);
        recalcCalc();
        var tabEl = $('#tab-calc');
        if (tabEl && tabEl.scrollIntoView) tabEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    resetCalc();
    resetCheck();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
