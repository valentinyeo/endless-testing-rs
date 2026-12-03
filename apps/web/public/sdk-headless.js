(function () {
  const CFG = (window.AB_CONFIG = window.AB_CONFIG || {});
  const BASE = CFG.base || window.location.origin;
  const TEST_ID = CFG.testId;

  let ACTIVE_TEST_ID = TEST_ID || null;
  let ACTIVE_TEST_NAME = null;
  let _cachedLabel = null;

  const CREDENTIALS = 'omit';
  const EXTRA_HEADERS = CFG.headers || {};
  const DEBUG_ANALYTICS = !!CFG.debugAnalytics;

  function dbg(ctx, err) {
    if (DEBUG_ANALYTICS) console.debug('[AB][swallow]', ctx, err);
  }

  const ANALYTICS_PATH = CFG.analyticsPath || '/api/events';
  const AUTO_TRACK_CLICKS = CFG.autoTrackClicks ?? true;
  const CONVERSION_ONCE_PER_SESSION = CFG.conversionOncePerSession ?? false;

  const BLOCK_UNTIL_VARIANTS = CFG.blockUntilVariants ?? true;
  const LOADER_TIMEOUT_MS = CFG.loaderTimeoutMs ?? 6000;
  const CTA_NAV_DELAY_MS = CFG.ctaNavDelayMs ?? 100;
  const LOADER_TEXT = CFG.loaderText || 'Loading experiment…';

  const CHOICE_LS_KEY = 'ab_choice_v1';
  const CHOICE_TTL_MS = CFG.stickyChoiceTtlMs ?? 0;

  const SESSION_DURATION_MS = CFG.sessionDurationMs ?? 30 * 24 * 60 * 60 * 1000;

  if (DEBUG_ANALYTICS) console.log('[AB SDK] CREDENTIALS =', CREDENTIALS);

  const DOMAIN_ID = CFG.domainId || null;

  let ALLOWED_BUTTON_TEXTS = [
    'start deep work mode',
    'book call',
    'book 15 min intro call',
    'subscribe',
  ];
  let KIND_BY_TEXT = {
    'start deep work mode': 'prime',
    'book call': 'tertiary',
    'book 15 min intro call': 'tertiary',
    subscribe: 'secondary',
  };
  let CONVERSION_METRICS = null;
  let runMetricsApplied = false;

  function applyConversionMetricsFromPayload(metrics) {
    if (!metrics) return;
    CONVERSION_METRICS = metrics;
    ALLOWED_BUTTON_TEXTS = [];
    ALLOWED_BUTTON_TEXTS.push(
      ...(metrics.primeMetric?.keywords || []).map((k) => k.toLowerCase().trim())
    );
    (metrics.secondaryMetrics || []).forEach((m) => {
      ALLOWED_BUTTON_TEXTS.push(...(m.keywords || []).map((k) => k.toLowerCase().trim()));
    });
    (metrics.tertiaryMetrics || []).forEach((m) => {
      ALLOWED_BUTTON_TEXTS.push(...(m.keywords || []).map((k) => k.toLowerCase().trim()));
    });
    ALLOWED_BUTTON_TEXTS = [...new Set(ALLOWED_BUTTON_TEXTS)].filter(Boolean);
    KIND_BY_TEXT = {};
    (metrics.primeMetric?.keywords || []).forEach((k) => {
      KIND_BY_TEXT[k.toLowerCase().trim()] = 'prime';
    });
    (metrics.secondaryMetrics || []).forEach((m) => {
      (m.keywords || []).forEach((k) => {
        KIND_BY_TEXT[k.toLowerCase().trim()] = 'secondary';
      });
    });
    (metrics.tertiaryMetrics || []).forEach((m) => {
      (m.keywords || []).forEach((k) => {
        KIND_BY_TEXT[k.toLowerCase().trim()] = 'tertiary';
      });
    });
  }

  async function loadConversionMetrics() {
    if (!DOMAIN_ID) {
      if (DEBUG_ANALYTICS)
        console.log('[AB SDK] No domainId provided, using default conversion metrics');
      return;
    }
    try {
      const response = await fetch(`${BASE}/api/conversion-metrics/${DOMAIN_ID}`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: CREDENTIALS,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const metrics = await response.json();
      if (runMetricsApplied) {
        if (DEBUG_ANALYTICS)
          console.log('[AB SDK] Skipping domain metrics (run-scoped already applied)');
        return;
      }
      applyConversionMetricsFromPayload(metrics);
      if (DEBUG_ANALYTICS)
        console.log('[AB SDK] Loaded conversion metrics (domain):', {
          domainId: DOMAIN_ID,
          allowedButtonTexts: ALLOWED_BUTTON_TEXTS.length,
          kindByText: Object.keys(KIND_BY_TEXT).length,
        });
    } catch (err) {
      console.warn(
        '[AB SDK] Failed to load conversion metrics, using defaults:',
        err?.message || err
      );
    }
  }

  async function loadConversionMetricsForRun(domainId, runId) {
    if (!domainId || !runId) return;
    try {
      const response = await fetch(
        `${BASE}/api/conversion-metrics/${domainId}?runId=${encodeURIComponent(runId)}`,
        {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
          credentials: CREDENTIALS,
        }
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const metrics = await response.json();
      applyConversionMetricsFromPayload(metrics);
      runMetricsApplied = true;
      if (DEBUG_ANALYTICS)
        console.log('[AB SDK] Loaded run-scoped conversion metrics:', {
          domainId,
          runId,
          allowedButtonTexts: ALLOWED_BUTTON_TEXTS.length,
          sample: ALLOWED_BUTTON_TEXTS.slice(0, 5),
        });
    } catch (err) {
      console.warn(
        '[AB SDK] Failed to load run conversion metrics, keeping existing:',
        err?.message || err
      );
    }
  }

  loadConversionMetrics();

  function _canonicalName(kind, normalizedText) {
    if (!CONVERSION_METRICS) {
      if (kind === 'prime') return 'deep_work';

      if (kind === 'secondary') return 'subscribe';
      if (kind === 'tertiary') {
        if (normalizedText === 'book 15 min intro call') return 'book_15_min_intro_call';
        return 'book_call';
      }
      return 'conversion';
    }

    if (kind === 'prime') {
      return CONVERSION_METRICS.primeMetric?.canonicalName || 'deep_work';
    }
    if (kind === 'secondary') {
      const secondary = (CONVERSION_METRICS.secondaryMetrics || []).find((m) =>
        (m.keywords || []).some((k) => k.toLowerCase().trim() === normalizedText)
      );
      return secondary?.canonicalName || 'subscribe';
    }
    if (kind === 'tertiary') {
      const tertiary = (CONVERSION_METRICS.tertiaryMetrics || []).find((m) =>
        (m.keywords || []).some((k) => k.toLowerCase().trim() === normalizedText)
      );
      return tertiary?.canonicalName || 'book_call';
    }
    return 'conversion';
  }
  function _norm(s) {
    return String(s || '')
      .replace(/\s+/g, ' ')
      .toLowerCase()
      .trim();
  }
  function _visibleLabel(el) {
    if (!el) return '';
    const txt = el.innerText || el.textContent || '';
    return _norm(txt);
  }
  function _matchLabel(label) {
    if (!label) return null;
    const matched = ALLOWED_BUTTON_TEXTS.filter((kw) => label === kw || label.includes(kw)).sort(
      (a, b) => b.length - a.length
    )[0];
    if (!matched) return null;
    const kind = KIND_BY_TEXT[matched] || null;
    if (!kind) return null;
    return { kind, text: matched };
  }
  function _classifyExact(el) {
    const direct = _matchLabel(_visibleLabel(el));
    if (direct) return direct;
    try {
      const changed =
        el && el.hasAttribute && el.hasAttribute('data-ab-orig-label')
          ? el
          : el && el.querySelector
            ? el.querySelector('[data-ab-orig-label]')
            : null;
      if (changed) return _matchLabel(_norm(changed.getAttribute('data-ab-orig-label')));
    } catch (e) {
      dbg('classifyOrigLabel', e);
    }
    return null;
  }

  const style = document.createElement('style');
  style.id = 'ab-highlight-styles';
  style.textContent = `
      body[data-ab-dev="1"] [data-ab-highlight="1"] {
        outline: 2px solid rgba(76, 101, 255, 0.7) !important;
        outline-offset: 3px !important;
        border-radius: 3px !important;
        position: relative !important;
      }
      body[data-ab-dev="1"] [data-ab-highlight="1"]::after {
        content: attr(data-ab-test-name) !important;
        position: absolute !important;
        top: -22px !important;
        left: 0 !important;
        background: #4c65ff !important;
        color: #fff !important;
        font-size: 10px !important;
        font-family: system-ui, sans-serif !important;
        padding: 2px 6px !important;
        border-radius: 3px !important;
        white-space: nowrap !important;
        z-index: 2147483646 !important;
        pointer-events: none !important;
        line-height: 14px !important;
        font-weight: 500 !important;
        letter-spacing: 0.01em !important;
      }
      body:not([data-ab-dev="1"]) [data-ab-highlight="1"] {
        outline: none !important;
        outline-offset: 0 !important;
      }

      #ab-dev-switcher {
        position: fixed;
        z-index: 2147483647;
        right: 14px;
        bottom: 14px;
        background: rgba(20,22,34,0.95);
        color: #e7e9f1;
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 10px;
        box-shadow: 0 10px 40px rgba(0,0,0,0.45);
        font: 12px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;
        padding: 10px 12px;
        min-width: 240px;
        max-width: 500px;
        width: min(90vw, 360px);
        backdrop-filter: saturate(130%) blur(2px);
      }

      #ab-dev-switcher .row { display:flex; gap:8px; align-items:center; overflow:hidden; }
      #ab-dev-switcher .title { font-weight:600; opacity:.9; margin-bottom:6px; display:flex; gap:6px; }
      #ab-dev-switcher select, #ab-dev-switcher button {
        font: inherit; color: inherit; background: #000;
        border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; padding: 6px 8px;
      }
      #ab-dev-switcher .sub { opacity:.7; font-size:11px; margin-top:6px; max-width:70%; }
      #ab-dev-switcher .pill { padding:2px 6px; border-radius:6px; background: rgba(255,255,255,0.08); font-size:11px; }
  `;
  document.head.appendChild(style);

  let variants = [];
  let selectedVariantId = null;
  let controlVariantId = null;
  const changeBackups = new Map();
  const compiledById = new Map();

  let currentAllocations = null;

  const LS_VID_KEY = 'ab_vid';
  const LS_ALLOC_KEY = 'ab_alloc';
  const SS_CONV_KEY = 'ab_conversions_sent';
  const STICKY_DAYS_DEFAULT = 90;
  const stickyMs = () => {
    const cfgDays =
      (window.AB_CONFIG && Number(window.AB_CONFIG.stickyDays)) || STICKY_DAYS_DEFAULT;
    return Math.max(1, cfgDays) * 24 * 60 * 60 * 1000;
  };

  const joinBase = (base, path) =>
    `${String(base).replace(/\/+$/, '')}/${String(path).replace(/^\/+/, '')}`;
  const nowIso = () => new Date().toISOString();
  const uuid = () =>
    crypto && crypto.randomUUID
      ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-xxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0,
            v = c === 'x' ? r : (r & 0) | 0x8;
          return v.toString(16);
        });

  function getVisitorId() {
    try {
      let id = localStorage.getItem(LS_VID_KEY);
      if (!id) {
        id = uuid();
        localStorage.setItem(LS_VID_KEY, id);
      }
      return id;
    } catch {
      return uuid();
    }
  }
  function getSessionId() {
    try {
      let sid = sessionStorage.getItem('ab_sid');
      if (!sid) {
        sid = uuid();
        sessionStorage.setItem('ab_sid', sid);
      }
      return sid;
    } catch {
      return uuid();
    }
  }
  function getConversionsSent() {
    try {
      const raw = sessionStorage.getItem(SS_CONV_KEY);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  }
  function addConversionSent(name) {
    try {
      const set = getConversionsSent();
      set.add(String(name));
      sessionStorage.setItem(SS_CONV_KEY, JSON.stringify(Array.from(set)));
    } catch (e) {
      dbg('saveConvSent', e);
    }
  }
  function saveJSON(key, obj) {
    try {
      localStorage.setItem(key, JSON.stringify(obj));
    } catch (e) {
      dbg('saveJSON', e);
    }
  }
  function loadJSON(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function saveSessionJSON(key, obj) {
    try {
      sessionStorage.setItem(key, JSON.stringify(obj));
    } catch (e) {
      dbg('saveSessionJSON', e);
    }
  }
  function loadSessionJSON(key, fallback = null) {
    try {
      const raw = sessionStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  const LS_IMP_KEY = 'ab_imp';
  function loadImpressionMap() {
    const raw = loadJSON(LS_IMP_KEY, null);
    return raw && typeof raw === 'object' ? raw : {};
  }
  function impressionAllowedForTest(testId) {
    const last = Number(loadImpressionMap()[String(testId)]) || 0;
    return !last || Date.now() - last >= SESSION_DURATION_MS;
  }
  function markImpressionForTest(testId) {
    const now = Date.now();
    const map = loadImpressionMap();
    const out = {};
    for (const [id, ts] of Object.entries(map)) {
      if (now - Number(ts) < SESSION_DURATION_MS) out[id] = Number(ts);
    }
    out[String(testId)] = now;
    saveJSON(LS_IMP_KEY, out);
  }

  function isAutomatedBrowser() {
    try {
      return !CFG.trackAutomation && !!(navigator && navigator.webdriver);
    } catch {
      return false;
    }
  }

  function getStickyChoice() {
    return loadJSON(CHOICE_LS_KEY, null);
  }
  function setStickyChoice(variantId) {
    saveJSON(CHOICE_LS_KEY, { variant_id: variantId ?? null, ts: Date.now() });
  }
  function clearStickyChoice() {
    try {
      localStorage.removeItem(CHOICE_LS_KEY);
    } catch (e) {
      dbg('clearStickyChoice', e);
    }
  }

  function canonicalizeUrlForTests(raw) {
    try {
      const url = new URL(raw);
      const DEV_PARAMS = ['user', 'vid', 'variant', 'abdev', 'preview'];

      DEV_PARAMS.forEach((name) => url.searchParams.delete(name));
      url.hash = '';

      return url.toString();
    } catch {
      return raw;
    }
  }

  function isDevUser() {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('user') || '').toLowerCase() === 'dev';
    } catch {
      return false;
    }
  }

  function isAiUser() {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('user') || '').toLowerCase() === 'ai';
    } catch {
      return false;
    }
  }

  function sendAnalytics(dto) {
    try {
      const url = joinBase(BASE, ANALYTICS_PATH);
      if (DEBUG_ANALYTICS) console.log('[AB][analytics] ->', url, dto);
      const payload = JSON.stringify(dto);

      const sameOrigin = (() => {
        try {
          return new URL(url).origin === window.location.origin;
        } catch {
          return false;
        }
      })();

      const unloadSafe = dto && (dto.event_type === 'click' || dto.event_type === 'conversion');
      if (navigator.sendBeacon && (sameOrigin || unloadSafe)) {
        const ok = navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
        if (ok) return;
      }

      fetch(url, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        cache: 'no-store',
        keepalive: true,
      }).catch((err) => {
        if (DEBUG_ANALYTICS) console.warn('[AB][analytics] fetch failed', err);
      });
    } catch (e) {
      if (DEBUG_ANALYTICS) console.warn('[AB][analytics] failed', e);
    }
  }

  function pingSnippetSeen() {
    try {
      if (isDevUser() || isAiUser() || isAutomatedBrowser()) return;
      const pageUrl = String(window.location.href || '');
      if (!/^https?:\/\//i.test(pageUrl)) return;
      const dto = {
        session_id: getSessionId(),
        visitor_id: getVisitorId(),
        event_type: 'bounce',
        page_url: pageUrl,
        referrer: document.referrer || '',
        user_agent: navigator.userAgent,
        metadata: { kind: 'snippet' },
      };
      fetch(joinBase(BASE, ANALYTICS_PATH), {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
        cache: 'no-store',
        keepalive: true,
      }).catch((err) => dbg('snippetPing', err));
    } catch (err) {
      dbg('snippetPing', err);
    }
  }

  function mapEventType(t) {
    if (t === 'click') return 'click';
    if (t === 'conversion') return 'conversion';
    if (t === 'bounce') return 'bounce';
    return 'impression';
  }

  function composeDto(event_type, metadata) {
    if (
      (isDevUser && typeof isDevUser === 'function' && isDevUser()) ||
      (typeof isAiUser === 'function' && isAiUser())
    ) {
      if (DEBUG_ANALYTICS)
        console.warn('[AB][analytics] dev/ai mode → skip analytics.', {
          dev: isDevUser(),
          ai: isAiUser(),
        });
      return null;
    }

    if (isAutomatedBrowser()) return null;

    if (TEST_ID) {
      if (DEBUG_ANALYTICS) console.warn('[AB][analytics] Explicit TEST_ID set → skip analytics.');
      return null;
    }
    if (!ACTIVE_TEST_ID) {
      if (DEBUG_ANALYTICS)
        console.warn('[AB][analytics] No active test resolved → skip analytics.');
      return null;
    }
    const mapped = mapEventType(event_type);
    const vid = selectedVariantId ?? controlVariantId ?? null;

    return {
      test_id: ACTIVE_TEST_ID,
      variant_id: vid,
      session_id: getSessionId(),
      visitor_id: getVisitorId(),
      event_type: mapped,
      page_url: window.location.href,
      referrer: document.referrer || '',
      user_agent: navigator.userAgent,
      ip_hash: CFG.ipHash || undefined,
      metadata: Object.assign(
        {
          ts: nowIso(),
          visitor_id: getVisitorId(),
          is_control: !selectedVariantId,
          user_id: CFG.userId || undefined,
        },
        metadata && typeof metadata === 'object' ? metadata : {}
      ),
    };
  }

  function composeDtoForAllocation(event_type, allocation, metadata) {
    if (!allocation || !allocation.test || !allocation.variant) return null;
    if (allocation.allocationSource === 'winner') return null;

    try {
      if (
        (isDevUser && typeof isDevUser === 'function' && isDevUser()) ||
        (typeof isAiUser === 'function' && isAiUser())
      ) {
        if (DEBUG_ANALYTICS)
          console.warn('[AB][analytics] dev/ai mode (multi allocation) → skip analytics.', {
            dev: isDevUser(),
            ai: isAiUser(),
          });
        return null;
      }
    } catch (e) {
      dbg('devUserCheckMulti', e);
    }

    if (isAutomatedBrowser()) return null;

    if (allocation.exposed === false) return null;

    if (TEST_ID) {
      if (DEBUG_ANALYTICS)
        console.warn('[AB][analytics] Explicit TEST_ID set (multi allocation) → skip analytics.');
      return null;
    }

    const testObj = allocation.test || {};
    const variantObj = allocation.variant || {};

    const testIdRaw = testObj.id ?? testObj._id;
    const variantIdRaw = variantObj.id ?? variantObj._id ?? variantObj.variantId ?? variantObj.uuid;

    if (!testIdRaw || !variantIdRaw) {
      if (DEBUG_ANALYTICS)
        console.warn('[AB][analytics] Missing test/variant id for allocation, skipping.');
      return null;
    }

    const mapped = mapEventType(event_type);

    return {
      test_id: String(testIdRaw),
      variant_id: String(variantIdRaw),
      session_id: getSessionId(),
      visitor_id: getVisitorId(),
      event_type: mapped,
      page_url: window.location.href,
      referrer: document.referrer || '',
      user_agent: navigator.userAgent,
      ip_hash: CFG.ipHash || undefined,
      metadata: Object.assign(
        {
          ts: nowIso(),
          visitor_id: getVisitorId(),
          is_control: !!(variantObj.is_control ?? variantObj.isControl),
          user_id: CFG.userId || undefined,
        },
        metadata && typeof metadata === 'object' ? metadata : {}
      ),
    };
  }

  function track(type, meta = {}) {
    const dto = composeDto(type, meta);
    if (!dto) return;

    if (dto.event_type === 'impression') {
      if (!impressionAllowedForTest(dto.test_id)) {
        if (DEBUG_ANALYTICS) {
          console.log('[AB][analytics] skip impression: visitor already counted for this test', {
            test_id: dto.test_id,
            variant_id: dto.variant_id,
          });
        }
        return;
      }
      markImpressionForTest(dto.test_id);
    }

    sendAnalytics(dto);
  }

  function trackImpression(appliedCount) {
    track('impression', { applied_changes: appliedCount || 0 });
  }

  function getClickDtos(name, meta) {
    const payloadMeta = Object.assign({ name: String(name || 'click') }, meta || {});
    if (
      Array.isArray(currentAllocations) &&
      currentAllocations.length &&
      !TEST_ID &&
      !(isDevUser && typeof isDevUser === 'function' && isDevUser())
    ) {
      return currentAllocations
        .map((alloc) => composeDtoForAllocation('click', alloc, payloadMeta))
        .filter(Boolean);
    }
    const dto = composeDto('click', payloadMeta);
    return dto ? [dto] : [];
  }

  function trackClick(name, meta) {
    const dtos = getClickDtos(name, meta);
    for (const dto of dtos) sendAnalytics(dto);
  }

  function getConversionDtos(name, value, meta) {
    const convName = String(name || 'conversion');
    if (CONVERSION_ONCE_PER_SESSION) {
      const sent = getConversionsSent();
      if (sent.has(convName)) return [];
      addConversionSent(convName);
    }
    const payload = { name: convName };
    if (value != null) payload.value = Number(value);
    if (meta && typeof meta === 'object') Object.assign(payload, meta);

    if (
      Array.isArray(currentAllocations) &&
      currentAllocations.length &&
      !TEST_ID &&
      !(isDevUser && typeof isDevUser === 'function' && isDevUser())
    ) {
      return currentAllocations
        .map((alloc) => composeDtoForAllocation('conversion', alloc, payload))
        .filter(Boolean);
    }
    const dto = composeDto('conversion', payload);
    return dto ? [dto] : [];
  }

  function trackConversion(name, value, meta) {
    const dtos = getConversionDtos(name, value, meta);
    for (const dto of dtos) sendAnalytics(dto);
  }

  let __abPendingUnloadEvents = [];
  let __abPagehideFlushBound = false;
  function ensurePagehideFlush() {
    if (__abPagehideFlushBound) return;
    __abPagehideFlushBound = true;
    window.addEventListener(
      'pagehide',
      function () {
        const pending = __abPendingUnloadEvents;
        __abPendingUnloadEvents = [];
        for (const dto of pending) {
          try {
            const url = joinBase(BASE, ANALYTICS_PATH);
            const payload = JSON.stringify(dto);
            if (navigator.sendBeacon) {
              navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
            }
          } catch (err) {
            if (DEBUG_ANALYTICS) console.warn('[AB][unload] beacon send failed', err);
          }
        }
      },
      true
    );
  }
  function queueForUnloadFlush(dtos) {
    if (!dtos || !dtos.length) return;
    ensurePagehideFlush();
    __abPendingUnloadEvents.push.apply(__abPendingUnloadEvents, dtos);
  }

  window.AB = Object.assign(window.AB || {}, {
    track,
    trackClick,
    trackConversion,
    get ids() {
      return { visitor_id: getVisitorId(), session_id: getSessionId() };
    },
    setUser(id) {
      CFG.userId = id;
    },
    getSelectedVariant() {
      return selectedVariantId;
    },
    async applyVariant(idOrKey) {
      if (!idOrKey) return applyVariantInternal(null);
      const byKey = variants.find((v) => v.key === idOrKey)?.id;
      return applyVariantInternal(byKey || String(idOrKey));
    },
  });

  function escapeSelectorForQuery(raw) {
    if (typeof raw !== 'string') return raw;
    const classToken = /\.((?:[^.\s#>+~\[\](),]+|\[[^\]]*\])+)/g;
    return raw.replace(classToken, function (_, cls) {
      return (
        '.' +
        (typeof CSS !== 'undefined' && CSS.escape
          ? CSS.escape(cls)
          : cls
              .replace(/\\/g, '\\\\')
              .replace(/!/g, '\\!')
              .replace(/\[/g, '\\[')
              .replace(/\]/g, '\\]')
              .replace(/\//g, '\\/')
              .replace(/:/g, '\\:'))
      );
    });
  }

  function backupFor(selector, field, prev) {
    if (!changeBackups.has(selector)) changeBackups.set(selector, {});
    const b = changeBackups.get(selector);
    if (b[field] === undefined) b[field] = prev;
  }
  function markNode(el) {
    if (el && el.nodeType === 1) {
      el.setAttribute('data-ab-highlight', '1');
      if (_cachedLabel) el.setAttribute('data-ab-test-name', _cachedLabel);
    }
  }
  function _updateTestLabel(name) {
    ACTIVE_TEST_NAME = name;
    if (!name) {
      _cachedLabel = null;
      return;
    }
    var label = name.split(/\s[\u2014\u2013]\s/)[0] || name;
    _cachedLabel = label.length > 40 ? label.slice(0, 38) + '\u2026' : label;
  }
  function markChanged(selector) {
    const sel = escapeSelectorForQuery(selector);
    const els = document.querySelectorAll(sel);
    if (!els || els.length === 0) return false;
    els.forEach(markNode);
    return true;
  }

  function applyHtml(selector, inner_html, textOnly = false) {
    const sel = escapeSelectorForQuery(selector);
    const el = document.querySelector(sel);
    if (!el) return false;
    backupFor(selector, 'innerHTML', el.innerHTML);
    if (!el.hasAttribute('data-ab-orig-label')) {
      el.setAttribute('data-ab-orig-label', _visibleLabel(el));
    }
    const next = inner_html == null ? '' : String(inner_html);
    if (textOnly) el.textContent = next;
    else el.innerHTML = next;
    markChanged(selector);
    return true;
  }
  function applyAttr(selector, attrs) {
    const sel = escapeSelectorForQuery(selector);
    const el = document.querySelector(sel);
    if (!el) return false;
    backupFor(
      selector,
      'attributes',
      Array.from(el.attributes).map((a) => [a.name, a.value])
    );
    if (attrs && typeof attrs === 'object') {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null) el.removeAttribute(k);
        else el.setAttribute(k, String(v));
      }
    }
    markChanged(selector);
    return true;
  }
  function applyCss(selector, cssText) {
    const sel = escapeSelectorForQuery(selector);
    const el = document.querySelector(sel);
    if (!el) return false;
    backupFor(selector, 'style', el.getAttribute('style'));
    if (typeof cssText === 'string') el.setAttribute('style', cssText);
    markChanged(selector);
    return true;
  }
  function applyJs(code) {
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
      console.warn(
        '[AB][security] Executing variant JS via new Function. Verify variants originate from trusted API sources.'
      );
    }
    try {
      new Function(code)();
      return true;
    } catch (e) {
      console.error('[AB] JS apply failed:', e);
      return false;
    }
  }
  function applyInsert(selector, where, html) {
    const sel = escapeSelectorForQuery(selector);
    const el = document.querySelector(sel);
    if (!el) return false;

    const temp = document.createElement('div');
    temp.innerHTML = html || '';
    const nodes = Array.from(temp.childNodes);

    const safeInsertBefore = (parent, newNode, refNode) => {
      if (!parent || !parent.insertBefore) return false;
      try {
        parent.insertBefore(newNode, refNode || null);
        return true;
      } catch {
        return false;
      }
    };
    const safeAppend = (parent, newNode) => {
      if (!parent || !parent.appendChild) return false;
      try {
        parent.appendChild(newNode);
        return true;
      } catch {
        return false;
      }
    };

    switch (where || 'append') {
      case 'before':
        nodes.forEach((n) => {
          if (safeInsertBefore(el.parentNode, n, el) && n.nodeType === 1) markNode(n);
        });
        break;
      case 'after':
        nodes.reverse().forEach((n) => {
          if (safeInsertBefore(el.parentNode, n, el.nextSibling) && n.nodeType === 1) markNode(n);
        });
        break;
      case 'prepend':
        nodes.reverse().forEach((n) => {
          try {
            el.insertBefore(n, el.firstChild || null);
          } catch {
            safeAppend(el, n);
          }
          if (n.nodeType === 1) markNode(n);
        });
        break;
      case 'append':
      default:
        nodes.forEach((n) => {
          safeAppend(el, n);
          if (n.nodeType === 1) markNode(n);
        });
        break;
    }
    markNode(el);
    el.setAttribute('data-ab-inserted', 'true');
    return true;
  }

  function revertAll() {
    document
      .querySelectorAll('[data-ab-highlight="1"]')
      .forEach((el) => el.removeAttribute('data-ab-highlight'));
    document
      .querySelectorAll('[data-ab-orig-label]')
      .forEach((el) => el.removeAttribute('data-ab-orig-label'));

    for (const [selector, snapshot] of changeBackups.entries()) {
      const el = document.querySelector(escapeSelectorForQuery(selector));
      if (!el) continue;
      if (snapshot.innerHTML !== undefined) el.innerHTML = snapshot.innerHTML;
      if (snapshot.attributes !== undefined) {
        Array.from(el.attributes).forEach((a) => el.removeAttribute(a.name));
        snapshot.attributes.forEach(([k, v]) => el.setAttribute(k, v));
      }
      if (snapshot.style !== undefined) {
        if (snapshot.style == null) el.removeAttribute('style');
        else el.setAttribute('style', snapshot.style);
      }
      if (snapshot.className !== undefined) {
        el.className = snapshot.className;
      }
      if (el.hasAttribute('data-ab-inserted')) el.removeAttribute('data-ab-inserted');
    }
    changeBackups.clear();
  }

  function waitForSelector(selector, timeoutMs = 5000) {
    const sel = escapeSelectorForQuery(selector);
    return new Promise((resolve) => {
      const start = performance.now();
      function check() {
        const el = document.querySelector(sel);
        if (el) return resolve(true);
        if (performance.now() - start >= timeoutMs) return resolve(false);
        setTimeout(check, 50);
      }
      check();
    });
  }

  function matchesOne(selector) {
    try {
      return document.querySelectorAll(escapeSelectorForQuery(selector)).length === 1;
    } catch {
      return false;
    }
  }

  function whenDomReady() {
    return new Promise((resolve) => {
      if (document.readyState === 'interactive' || document.readyState === 'complete')
        return resolve();
      document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });
  }

  async function apiFetchJSON(path) {
    const url = joinBase(BASE, path);
    try {
      console.info('[AB][api] GET', url);
      const res = await fetch(url, {
        credentials: CREDENTIALS,
        headers: { Accept: 'application/json', ...EXTRA_HEADERS },
      });
      console.info('[AB][api] <--', res.status, url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      console.warn('[AB] API fetch failed', path, e);
      return null;
    }
  }

  function loadStickyAllocs() {
    const raw = loadJSON(LS_ALLOC_KEY, null);
    if (!raw || typeof raw !== 'object') return {};
    const now = Date.now();
    const out = {};
    let changed = false;
    for (const [testId, entry] of Object.entries(raw)) {
      if (entry && typeof entry === 'object' && entry.variantId && entry.exp > now) {
        out[testId] = entry;
      } else {
        changed = true;
      }
    }
    if (changed) saveJSON(LS_ALLOC_KEY, out);
    return out;
  }
  function persistStickyAllocs(allocs) {
    const ms = stickyMs();
    const now = Date.now();
    const current = loadStickyAllocs();
    for (const a of allocs || []) {
      const testId = a && a.testId ? String(a.testId) : null;
      const variantId = a && a.variantId ? String(a.variantId) : null;
      if (!testId || !variantId) continue;
      current[testId] = { variantId, exp: now + ms };
    }
    saveJSON(LS_ALLOC_KEY, current);
  }
  function encodeKnownAllocs(allocs) {
    const map = {};
    for (const [testId, entry] of Object.entries(allocs)) {
      map[testId] = entry.variantId;
    }
    if (!Object.keys(map).length) return '';
    try {
      const json = JSON.stringify(map);
      const b64 = btoa(unescape(encodeURIComponent(json)));
      return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch {
      return '';
    }
  }

  async function fetchAllocationsByUrl(pageHref) {
    const canonicalUrl = canonicalizeUrlForTests(pageHref);
    const sticky = loadStickyAllocs();
    const knownParam = encodeKnownAllocs(sticky);
    const vid = getVisitorId();
    let qAlloc = `/api/tests/by-url-allocations?url=${encodeURIComponent(canonicalUrl)}`;
    if (vid) qAlloc += `&vid=${encodeURIComponent(vid)}`;
    if (knownParam) qAlloc += `&known=${knownParam}`;
    const data = await apiFetchJSON(qAlloc);
    if (!data) return [];
    const raw = Array.isArray(data)
      ? data
      : Array.isArray(data.allocations)
        ? data.allocations
        : [];
    try {
      const flat = raw
        .map((a) => {
          if (a && a.variant)
            return {
              testId: a.test?.id || a.test?._id,
              variantId: a.variant?.id || a.variant?._id,
            };
          if (a && a.testId && a.variantId) return { testId: a.testId, variantId: a.variantId };
          return null;
        })
        .filter(Boolean);
      if (flat.length) persistStickyAllocs(flat);
    } catch (e) {
      dbg('persistStickyAllocs', e);
    }
    return raw
      .map((a) => {
        if (a && a.variant) return a;
        if (!a || typeof a !== 'object') return null;
        return {
          allocationSource: a.allocationSource || null,
          selector: typeof a.selector === 'string' && a.selector ? a.selector : null,
          test: { id: a.testId, _id: a.testId, runId: a.runId, domainId: a.domainId },
          variant: {
            id: a.variantId,
            variantId: a.variantId,
            key: a.key,
            name: a.name || a.key,
            is_control: !!a.isControl,
            isControl: !!a.isControl,
            changes: a.changes || [],
            css: a.css || null,
            js: a.js || null,
          },
        };
      })
      .filter(Boolean);
  }

  async function loadAllocationsForNormalUser(pageHref) {
    const allocs = await fetchAllocationsByUrl(pageHref);
    if (!allocs || !allocs.length) {
      currentAllocations = null;
      return null;
    }

    currentAllocations = allocs;

    const first = allocs[0];
    if (first?.test?.runId && first?.test?.domainId) {
      await loadConversionMetricsForRun(first.test.domainId, first.test.runId);
    }

    variants = allocs.map((a, idx) => normalizeVariant(a.variant, idx)).filter(Boolean);

    compiledById.clear();
    for (const v of variants) {
      compiledById.set(String(v.id), {
        variantId: String(v.id),
        changes: v.changes,
      });
    }

    return currentAllocations;
  }

  async function fetchTestByUrl(pageHref, opts = {}) {
    const devMode = !!opts.devMode;
    const targetVariantId = opts.targetVariantId ? String(opts.targetVariantId) : null;

    const canonicalUrl = canonicalizeUrlForTests(pageHref);
    const q1 = `/api/tests/by-url?url=${encodeURIComponent(canonicalUrl)}`;
    let data = await apiFetchJSON(q1);

    if (data && Array.isArray(data.tests) && data.tests.length === 0) {
      return { id: null, variants: [], _source: 'by-url' };
    }

    if (data && Array.isArray(data.tests) && data.tests.length > 0) {
      let chosen = null;
      let chosenIndex = 0;
      let mode = 'uniform';

      if (devMode && targetVariantId) {
        for (let i = 0; i < data.tests.length; i++) {
          const t = data.tests[i];
          const vs = Array.isArray(t.variants) ? t.variants : [];
          const found = vs.some((v) => {
            const idRaw = v.id ?? v._id ?? v.variantId ?? v.uuid;
            return String(idRaw) === targetVariantId;
          });
          if (found) {
            chosen = t;
            chosenIndex = i;
            mode = 'vid-aware';
            break;
          }
        }
      }

      if (!chosen) {
        chosenIndex = Math.floor(Math.random() * data.tests.length);
        chosen = data.tests[chosenIndex];
        mode = 'uniform';
      }

      const chosenId = chosen && (chosen.id || chosen._id);
      const chosenVariants = Array.isArray(chosen.variants) ? chosen.variants : [];

      console.info('[AB] /by-url multi-test selection', {
        tests_count: data.tests.length,
        chosen_index: chosenIndex,
        chosen_test_id: chosenId || null,
        target_variant_id: targetVariantId,
        mode,
      });

      return {
        id: chosenId ? String(chosenId) : null,
        name: chosen.name || null,
        variants: chosenVariants,
        _source: mode === 'vid-aware' ? 'by-url:multi:vid-aware' : 'by-url:multi:uniform',
      };
    }

    if (data && Array.isArray(data.variants)) {
      return { ...data, _source: 'by-url:single' };
    }

    data = await apiFetchJSON('/api/tests/latest');
    if (data) data._source = 'latest';
    return data;
  }

  async function fetchTestWithVariants(opts = {}) {
    let test = null;

    if (ACTIVE_TEST_ID) {
      const path = `/api/tests/${encodeURIComponent(ACTIVE_TEST_ID)}`;
      console.info('[AB] fetching explicit testId via', path);
      test = await apiFetchJSON(path);
      if (test) test._source = 'by-id';
    } else {
      test = await fetchTestByUrl(window.location.href, opts);
      console.info('[AB] resolved test via', test?._source || 'unknown');
      if (test?.id) ACTIVE_TEST_ID = test.id;
    }
    return test;
  }

  function toSnakeChange(c) {
    if (!c || typeof c !== 'object') return null;

    let type = c.changeType ?? c.change_type ?? 'html';
    const inner = c.innerHtml ?? c.inner_html;
    const containsMarkup = typeof inner === 'string' && /<[^>]+>/.test(inner);

    if (type === 'text' && containsMarkup) {
      type = 'html';
    }

    if (!['text', 'html', 'attr', 'css', 'style', 'js', 'insert', 'remove'].includes(type)) {
      console.warn('[AB] Unknown change_type, skipping:', type);
      return null;
    }

    const textOnlyDefault = type === 'text' && !containsMarkup;

    return {
      selector: c.selector ?? '',
      selector_type: c.selectorType ?? c.selector_type ?? 'css',
      change_type: type,
      inner_html: inner,
      text_only: c.textOnly ?? c.text_only ?? textOnlyDefault,
      attributes: c.attributes,
      css_text: c.cssText ?? c.css_text,
      js_code: c.jsCode ?? c.js_code,
      insert_html: c.insertHtml ?? c.insert_html,
      insert_where: c.insertWhere ?? c.insert_where,
      wait_selector: c.waitSelector ?? c.wait_selector,
      apply_timing: c.applyTiming ?? c.apply_timing,
      enabled: c.enabled !== false,
      once: c.once !== false,
      description: c.description,
      llm_reasoning: c.llmReasoning ?? c.llm_reasoning,
      sort_order: c.sortOrder ?? c.sort_order,
    };
  }

  function normalizeVariant(v, idx = 0) {
    const idRaw = v.id ?? v._id ?? v.variantId ?? v.uuid;
    const id = String(idRaw ?? `gen-${idx}-${Math.random().toString(36).slice(2, 8)}`);

    const key = v.key || v.name || `v${idx + 1}`;
    const changes = Array.isArray(v.changes) ? v.changes.map(toSnakeChange).filter(Boolean) : [];

    const isControl =
      !!(v.is_control ?? v.isControl) ||
      String(key).toLowerCase() === 'control' ||
      /^control\b/i.test(String(v.name || ''));

    return {
      id,
      key,
      name: v.name || key,
      is_control: isControl,
      description: v.description || '',
      changes,
    };
  }

  async function loadVariantsFromTest(opts = {}) {
    const test = await fetchTestWithVariants(opts);

    if (test?.name) _updateTestLabel(test.name);

    const list = Array.isArray(test?.variants)
      ? test.variants
      : Array.isArray(test?.tests)
        ? test.tests.flatMap((t) => (Array.isArray(t.variants) ? t.variants : []))
        : [];

    variants = list.map((v, i) => normalizeVariant(v, i));
    controlVariantId = variants.find((v) => v.is_control)?.id || null;

    compiledById.clear();
    for (const v of variants) {
      compiledById.set(String(v.id), {
        variantId: String(v.id),
        changes: v.changes,
      });
    }
  }

  function applyDomChange(c) {
    switch (c.change_type) {
      case 'text':
      case 'html':
        return applyHtml(c.selector, c.inner_html, c.text_only === true) ? 1 : 0;
      case 'attr':
        return applyAttr(c.selector, c.attributes || {}) ? 1 : 0;
      case 'css':
      case 'style':
        return applyCss(c.selector, c.css_text || '') ? 1 : 0;
      case 'js':
        return applyJs(c.js_code || '') ? 1 : 0;
      case 'insert':
        return applyInsert(c.selector, c.insert_where || 'append', c.insert_html || '') ? 1 : 0;
      case 'remove': {
        const el = document.querySelector(escapeSelectorForQuery(c.selector));
        if (!el) return 0;
        backupFor(c.selector, 'removed', el.outerHTML);
        el.remove();
        return 1;
      }
      case 'class': {
        const el = document.querySelector(escapeSelectorForQuery(c.selector));
        if (!el || !c.attributes || c.attributes['class'] == null) return 0;
        backupFor(c.selector, 'className', el.className);
        el.className = c.attributes['class'];
        markChanged(c.selector);
        return 1;
      }
      default:
        return 0;
    }
  }

  async function prepareChange(c, domReadyState) {
    if (
      !domReadyState.ensured &&
      typeof c.apply_timing === 'string' &&
      c.apply_timing.replace(/[_-]/g, '').toLowerCase() === 'domready'
    ) {
      await whenDomReady();
      domReadyState.ensured = true;
    }
    if (!c.wait_selector && typeof c.selector === 'string') {
      await waitForSelector(c.selector, 1500);
    } else if (c.wait_selector) {
      const ok = await waitForSelector(c.wait_selector, 5000);
      if (!ok) console.warn('[AB] wait_selector timed out:', c.wait_selector);
    }
  }

  async function applyChangesList(changes) {
    const list = Array.isArray(changes) ? changes : [];
    let applied = 0;
    const domReadyState = { ensured: false };

    for (const c of list) {
      if (!c || c.enabled === false) continue;
      if (c.selector_type && c.selector_type !== 'css') continue;
      try {
        await prepareChange(c, domReadyState);
        if (c.change_type !== 'js' && !matchesOne(c.selector)) {
          console.warn('[AB] selector does not match exactly one element, skipped:', c.selector);
          continue;
        }
        applied += applyDomChange(c);
      } catch (e) {
        console.error('[AB] Apply failed for', c?.change_type, c?.selector, e);
      }
    }

    return applied;
  }

  async function applyCurrentAllocations() {
    if (!Array.isArray(currentAllocations) || !currentAllocations.length) {
      await chooseAndApplyStartupVariant();
      return;
    }

    revertAll();
    let totalApplied = 0;

    for (const alloc of currentAllocations) {
      if (!alloc || !alloc.variant) continue;

      const vRaw = alloc.variant;
      const idRaw = vRaw.id ?? vRaw._id ?? vRaw.variantId ?? vRaw.uuid;
      const bundle = idRaw != null ? compiledById.get(String(idRaw)) : null;
      const changes = Array.isArray(bundle?.changes) ? bundle.changes : [];
      let applied = 0;
      if (changes.length) {
        if (alloc.test && alloc.test.name) _updateTestLabel(alloc.test.name);
        applied = await applyChangesList(changes);
        totalApplied += applied;
        alloc.exposed = applied > 0;
      } else if (alloc.selector && alloc.allocationSource !== 'winner') {
        alloc.exposed = (await waitForSelector(alloc.selector, 1500)) && matchesOne(alloc.selector);
      } else {
        alloc.exposed = true;
      }

      const dto = composeDtoForAllocation('impression', alloc, {
        applied_changes: applied,
      });
      if (dto && impressionAllowedForTest(dto.test_id)) {
        sendAnalytics(dto);
        markImpressionForTest(dto.test_id);
      } else if (DEBUG_ANALYTICS) {
        console.log('[AB][analytics] skip multi alloc impression', {
          test_id: dto && dto.test_id,
          exposed: alloc.exposed,
        });
      }
    }

    selectedVariantId = null;

    announceAppliedVariant('apply-multi', null, totalApplied);
  }

  function stripTags(html) {
    try {
      const div = document.createElement('div');
      div.innerHTML = String(html || '');
      const txt = (div.textContent || div.innerText || '').replace(/\s+/g, ' ').trim();
      return txt;
    } catch {
      return String(html || '');
    }
  }

  function deriveSingleChangeText(v, maxLen = 80) {
    const changes = Array.isArray(v?.changes) ? v.changes : [];
    if (changes.length !== 1) return '';
    const c = changes[0];

    if (c.description && typeof c.description === 'string') {
      const t = c.description.trim();
      return t.length > maxLen ? t.slice(0, maxLen - 1) + '…' : t;
    }
    let raw = '';
    if (
      typeof c.inner_html === 'string' &&
      (c.change_type === 'text' || c.change_type === 'html')
    ) {
      raw = c.inner_html;
    } else if (typeof c.insert_html === 'string' && c.change_type === 'insert') {
      raw = c.insert_html;
    }
    const cleaned = stripTags(raw);
    if (!cleaned) return '';
    return cleaned.length > maxLen ? cleaned.slice(0, maxLen - 1) + '…' : cleaned;
  }

  function computeDisplayTitle(v) {
    const title = (v?.name || '').trim();
    const variantKey = v?.key || '';
    const singleChangeText = deriveSingleChangeText(v);
    const inPattern =
      !!title &&
      (/^control\b/i.test(title) ||
        /^v\d+\b/i.test(title) ||
        (variantKey ? new RegExp(`^${variantKey}\\b`, 'i').test(title) : false));
    if (inPattern) return title;
    if (variantKey && singleChangeText) return `${variantKey}: ${singleChangeText}`;
    if (variantKey) return variantKey;
    if (singleChangeText) return singleChangeText;
    return title || 'Variant';
  }

  function variantIndex(v) {
    const s = String(v?.key || v?.name || '');
    let m = s.match(/^v(\d+)\b/i);
    if (!m) m = s.match(/\bv(\d+)\b/i);
    return m ? parseInt(m[1], 10) : null;
  }

  function announceAppliedVariant(source, variantId, appliedCount) {
    try {
      const v =
        variantId == null
          ? variants.find((x) => x.is_control) || null
          : variants.find((x) => x.id === String(variantId)) || null;

      const label =
        variantId == null
          ? v
            ? computeDisplayTitle(v)
            : 'Control'
          : v
            ? computeDisplayTitle(v)
            : String(variantId);

      const detail = {
        event: 'ab_variant_applied',
        test_id: ACTIVE_TEST_ID || null,
        variant_id: variantId ?? null,
        variant_key: v?.key ?? null,
        variant_name: v?.name ?? (variantId == null ? 'Control' : null),
        is_control: variantId == null,
        applied_changes: Number(appliedCount || 0),
        source: source || 'apply',
        url: String(window.location.href),
        ts: nowIso(),
      };

      try {
        console.groupCollapsed?.(`[AB][applied] ${label} • changes=${detail.applied_changes}`);
        console.log('detail:', detail);
        console.groupEnd?.();
      } catch {
        console.log('[AB][applied]', label, detail);
      }

      try {
        const ev = new CustomEvent('ab:variant_applied', { detail });
        window.dispatchEvent(ev);
      } catch (e) {
        dbg('dispatchAppliedEvent', e);
      }

      try {
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push(detail);
      } catch (e) {
        dbg('pushDataLayer', e);
      }
    } catch (e) {
      console.warn('[AB][applied] log failed:', e);
    }
  }

  async function applyVariantInternal(variantId) {
    revertAll();

    try {
      const preview =
        variantId == null
          ? 'Control'
          : computeDisplayTitle(variants.find((v) => v.id === String(variantId))) ||
            String(variantId);
      console.info('[AB][apply] Applying variant:', preview, {
        variant_id: variantId ?? null,
      });
    } catch (e) {
      dbg('applyVariantLog', e);
    }

    if (!variantId) {
      selectedVariantId = null;
      announceAppliedVariant('apply', null, 0);
      trackImpression(0);
      return;
    }

    try {
      const bundle = compiledById.get(String(variantId));
      const changes = Array.isArray(bundle?.changes) ? bundle.changes : [];
      const applied = await applyChangesList(changes);

      selectedVariantId = String(variantId);

      announceAppliedVariant('apply', selectedVariantId, applied);
      trackImpression(applied);
    } catch (e) {
      console.error('[AB] applyVariant error:', e);
    }
  }

  function isControlToken(s) {
    const t = _norm(s);
    return t === 'control' || t === 'ctrl' || t === '0' || t === 'null';
  }
  function resolveVariantFromParam(vidRaw) {
    if (!vidRaw) return undefined;
    if (isControlToken(vidRaw)) return null;

    const raw = String(vidRaw);

    const byId = variants.find((v) => v.id === raw);
    if (byId) {
      if (byId.is_control) return null;
      return byId.id;
    }

    const lower = raw.toLowerCase();
    const byKey = variants.find((v) => (v.key || '').toLowerCase() === lower);
    if (byKey) {
      if (byKey.is_control) return null;
      return byKey.id;
    }
    const byName = variants.find((v) => (v.name || '').toLowerCase() === lower);
    if (byName) {
      if (byName.is_control) return null;
      return byName.id;
    }
    const byPattern = variants.find((v) => (v.key || v.name || '').toLowerCase() === lower);
    if (byPattern) {
      if (byPattern.is_control) return null;
      return byPattern.id;
    }
    return undefined;
  }

  function pickRandomVariantIdEqual() {
    const pool = [];
    const hasControl = variants.some((v) => v.is_control);
    if (hasControl) pool.push(null);
    for (const v of variants) {
      if (!v.is_control && v.id) pool.push(String(v.id));
    }
    if (pool.length === 0) return null;
    const idx = Math.floor(Math.random() * pool.length);
    return pool[idx];
  }

  async function chooseAndApplyStartupVariant() {
    const now = Date.now();
    const choice = getStickyChoice();
    const validIds = new Set(variants.map((v) => v.id));
    let toApply = null;
    let reuse = false;

    if (
      CHOICE_TTL_MS > 0 &&
      choice &&
      typeof choice.ts === 'number' &&
      now - choice.ts < CHOICE_TTL_MS
    ) {
      const id = choice.variant_id ?? null;
      if (id === null || validIds.has(id)) {
        toApply = id;
        reuse = true;
      }
    }

    if (!reuse) {
      toApply = pickRandomVariantIdEqual();
      if (CHOICE_TTL_MS > 0) setStickyChoice(toApply);

      console.info(
        '[AB][select] Startup choice:',
        toApply === null
          ? 'Control'
          : computeDisplayTitle(variants.find((v) => v.id === String(toApply))) || String(toApply),
        {
          variant_id: toApply ?? null,
          mode: 'equal-test/variant',
        }
      );
    }

    await applyVariantInternal(toApply);
  }

  function closestTracked(el) {
    if (!el) return null;
    return el.closest ? el.closest('[data-ab-click],[data-ab-conversion]') : null;
  }
  function isInsideSdk(_el) {
    if (!_el) return false;
    const host = document.getElementById('ab-dev-switcher');
    return !!(host && host.contains(_el));
  }
  function isButtonish(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'button') return true;
    if (tag === 'input') {
      const t = (el.getAttribute('type') || '').toLowerCase();
      if (t === 'button' || t === 'submit' || t === 'reset') return true;
    }
    if ((el.getAttribute('role') || '').toLowerCase() === 'button') return true;
    if (tag === 'a') {
      if (el.href || el.getAttribute('href')) return true;
      const cls = (el.className || '') + ' ' + (el.getAttribute('class') || '');
      if (/\b(btn|button|cta|primary|secondary)\b/i.test(cls)) return true;
    }
    return false;
  }
  function buildClickMeta(el) {
    const meta = {};
    meta.tag = (el.tagName || '').toLowerCase();
    const id = el.id || null;
    if (id) meta.element_id = id;
    const role = el.getAttribute('role');
    if (role) meta.role = role;
    const href = el.getAttribute('href');
    if (href) meta.href = href;
    const name = el.getAttribute('name');
    if (name) meta.element_name = name;
    const type = el.getAttribute('type');
    if (type) meta.type = type;
    const cls = el.className;
    if (cls && typeof cls === 'string') meta.class = cls;
    const txt = (el.innerText || el.textContent || '').trim();
    if (txt) meta.text = txt.slice(0, 160);
    return meta;
  }

  function wireAutoTracking() {
    if (!AUTO_TRACK_CLICKS) return;
    if (isDevUser && typeof isDevUser === 'function' && isDevUser()) return;

    document.addEventListener(
      'click',
      (e) => {
        try {
          const rawTarget = e.target;
          const clickTarget =
            rawTarget && rawTarget.nodeType === 3 ? rawTarget.parentElement : rawTarget;
          if (!clickTarget) return;
          if (isInsideSdk(clickTarget)) return;

          const tracked = closestTracked(clickTarget);
          const targetBtn =
            (clickTarget && clickTarget.closest
              ? clickTarget.closest("button, input, [role='button'], a")
              : null) || tracked;

          if (!targetBtn || !isButtonish(targetBtn)) {
            if (DEBUG_ANALYTICS) {
              console.warn('[AB][analytics] Click ignored: no button-like target.', {
                targetNodeType: rawTarget?.nodeType,
                targetTag: clickTarget?.tagName || null,
              });
            }
            return;
          }

          const cls = _classifyExact(targetBtn);
          if (!cls) {
            if (DEBUG_ANALYTICS) {
              const label = _visibleLabel(targetBtn);
              console.warn('[AB][analytics] Click NOT sent: button text not in CTA list.', {
                buttonText: label || '(empty)',
                allowedCount: ALLOWED_BUTTON_TEXTS.length,
              });
            }
            return;
          }

          const meta = buildClickMeta(targetBtn);
          const cname = _canonicalName(cls.kind, cls.text);
          if (DEBUG_ANALYTICS) {
            console.log('[AB][analytics] CTA matched', {
              visibleLabel: _visibleLabel(targetBtn),
              matchedKeyword: cls.text,
              metricKey: cname,
            });
          }

          const hasExplicitConversion = !!(
            tracked &&
            tracked.getAttribute &&
            tracked.getAttribute('data-ab-conversion') != null
          );

          const linkEl =
            targetBtn.tagName === 'A' && targetBtn.href
              ? targetBtn
              : targetBtn.closest && targetBtn.closest('a');
          const isLeftClickNoModifier = e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey;
          const wouldNavigateSameWindow =
            linkEl &&
            linkEl.href &&
            (!linkEl.target || String(linkEl.target).toLowerCase() === '_self');
          const isNavigatingLink = isLeftClickNoModifier && wouldNavigateSameWindow;

          if (isNavigatingLink) {
            e.preventDefault();
            e.stopPropagation();
            if (hasExplicitConversion) {
              const valAttr = tracked.getAttribute('data-ab-value');
              const value = valAttr != null ? Number(valAttr) : undefined;
              trackClick(cname, { ...meta, auto_from: 'conversion' });
              trackConversion(cname, value, meta);
            } else {
              trackClick(cname, Object.assign(meta, { auto_captured: true }));
            }
            const href = linkEl.href;
            const delaySec = CTA_NAV_DELAY_MS / 1000;
            console.log('[AB] CTA click recorded. Redirecting in ' + delaySec + 's to:', href);
            if (DEBUG_ANALYTICS) {
              console.log(
                '[AB][analytics] CTA click sent, redirecting in ' + CTA_NAV_DELAY_MS + 'ms',
                {
                  href,
                  cname,
                }
              );
            }
            setTimeout(function () {
              window.location.href = href;
            }, CTA_NAV_DELAY_MS);
            return;
          }

          if (hasExplicitConversion) {
            const valAttr = tracked.getAttribute('data-ab-value');
            const value = valAttr != null ? Number(valAttr) : undefined;
            trackClick(cname, { ...meta, auto_from: 'conversion' });
            trackConversion(cname, value, meta);
          } else {
            trackClick(cname, Object.assign(meta, { auto_captured: true }));
          }
        } catch (e) {
          dbg('autoCaptureTrack', e);
        }
      },
      true
    );
  }

  function showBlockingLoader() {
    if (!document.getElementById('ab-global-loader-style')) {
      const s = document.createElement('style');
      s.id = 'ab-global-loader-style';
      s.textContent = `
        #ab-global-loader{ position:fixed; inset:0; z-index:2147483646; display:flex; align-items:center; justify-content:center; background:rgba(6,10,24,0.92); backdrop-filter:saturate(130%) blur(2px); }
        #ab-global-loader .box{ min-width:260px; max-width:80vw; padding:18px 20px; border-radius:14px; border:1px solid rgba(255,255,255,0.12); background:linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0.02)); color:#e7e9f1; text-align:center; font:13px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif; box-shadow:0 20px 60px rgba(0,0,0,0.45); }
        #ab-global-loader .spin{ width:28px; height:28px; margin:0 auto 10px; border-radius:50%; border:3px solid rgba(255,255,255,0.2); border-top-color:#6b7cff; animation:abspin 1s linear infinite; }
        @keyframes abspin{to{transform:rotate(360deg)}}
        #ab-global-loader .sub{opacity:0.7;font-size:12px;margin-top:6px}
      `;
      document.head.appendChild(s);
    }
    let el = document.getElementById('ab-global-loader');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ab-global-loader';
      el.innerHTML = `
        <div class="box">
          <div class="spin"></div>
          <div>${LOADER_TEXT}</div>
          <div class="sub">Please wait…</div>
        </div>
      `;
      document.body.appendChild(el);
    }
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return {
      hide() {
        try {
          document.documentElement.style.overflow = prevOverflow || '';
          el && el.parentNode && el.parentNode.removeChild(el);
        } catch (e) {
          dbg('overlayHide', e);
        }
      },
    };
  }
  function delay(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function buildDevSwitcher() {
    const host = document.createElement('div');
    host.id = 'ab-dev-switcher';
    host.innerHTML = `
    <div class="title">
      <span>AB Switcher</span>
      <span class="pill">dev</span>
    </div>
    <div class="row">
      <select id="ab-dev-select" style="flex:1"></select>
    </div>
    <div class="row" style="margin-top:6px;justify-content:flex-start;">
      <span class="sub" id="ab-dev-current">current: control</span>
    </div>
  `;
    document.body.appendChild(host);

    const sel = host.querySelector('#ab-dev-select');
    const current = host.querySelector('#ab-dev-current');

    const controlVariant = variants.find((v) => v.is_control);
    const controlName =
      (controlVariant && typeof controlVariant.name === 'string' ? controlVariant.name : null) ||
      'Control';

    const optControl = document.createElement('option');
    optControl.value = '';
    optControl.textContent = `${controlName}`;
    sel.appendChild(optControl);

    const nonControls = variants
      .filter((v) => !v.is_control)
      .sort((a, b) => {
        const ia = variantIndex(a);
        const ib = variantIndex(b);
        if (ia != null && ib != null && ia !== ib) return ia - ib;
        if (ia != null && ib == null) return -1;
        if (ia == null && ib != null) return 1;
        const ka = String(a.key || a.name || '').toLowerCase();
        const kb = String(b.key || b.name || '').toLowerCase();
        if (ka < kb) return -1;
        if (ka > kb) return 1;
        return 0;
      });

    nonControls.forEach((v) => {
      const o = document.createElement('option');
      o.value = v.id;
      o.textContent = computeDisplayTitle(v);
      sel.appendChild(o);
    });

    function refreshLabel(id) {
      if (!id) {
        current.textContent = `current: Control: ${controlName}`;
        sel.value = '';
        return;
      }
      const v = variants.find((x) => x.id === id);
      const label = v ? computeDisplayTitle(v) : id;
      current.textContent = `current: ${label}`;
      sel.value = id;
    }

    sel.addEventListener('change', async () => {
      const chosen = sel.value || null;
      if (CHOICE_TTL_MS > 0) setStickyChoice(chosen);
      await applyVariantInternal(chosen);
      refreshLabel(selectedVariantId);
    });

    refreshLabel(selectedVariantId);

    window.AB = Object.assign(window.AB || {}, {
      _devRefresh() {
        refreshLabel(selectedVariantId);
      },
    });
  }

  (async function init() {
    let loaderCtl = null;
    pingSnippetSeen();

    const DEV = isDevUser();
    let rawVid = null;
    let targetVariantId = null;
    let normalHasAllocations = false;

    try {
      const params = new URLSearchParams(window.location.search);
      if (DEV) {
        rawVid = params.get('vid');
        if (rawVid) targetVariantId = String(rawVid);
      }
    } catch (e) {
      dbg('devUrlParamParse', e);
    }

    try {
      if (DEV) document.body.setAttribute('data-ab-dev', '1');
      else document.body.removeAttribute('data-ab-dev');
    } catch (e) {
      dbg('devBodyAttr', e);
    }

    let startupAbandoned = false;
    let startupFinished = false;
    if (BLOCK_UNTIL_VARIANTS) loaderCtl = showBlockingLoader();
    const startupPromise = (async () => {
      if (DEV) {
        await loadVariantsFromTest({
          devMode: DEV,
          targetVariantId,
        });
      } else {
        const allocs = await loadAllocationsForNormalUser(window.location.href);
        if (!startupAbandoned) {
          if (!allocs || !allocs.length) {
            await loadVariantsFromTest({
              devMode: false,
              targetVariantId: null,
            });
          } else {
            normalHasAllocations = true;
          }
        }
      }
      if (startupAbandoned) {
        currentAllocations = null;
        variants = [];
        controlVariantId = null;
        compiledById.clear();
        ACTIVE_TEST_ID = TEST_ID || null;
        normalHasAllocations = false;
      }
    })().finally(() => {
      startupFinished = true;
    });

    try {
      if (BLOCK_UNTIL_VARIANTS) {
        const timeoutPromise = delay(LOADER_TIMEOUT_MS).then(() => {
          if (!startupFinished) {
            startupAbandoned = true;
            throw new Error('Loader timeout');
          }
        });
        try {
          await Promise.race([startupPromise, timeoutPromise]);
        } catch (err) {
          if (startupAbandoned) startupPromise.catch(() => {});
          throw err;
        }
      } else {
        await startupPromise;
      }
    } catch (e) {
      console.warn('[AB] Could not load test/variants:', e);
      variants = [];
      controlVariantId = null;
      currentAllocations = null;
      compiledById.clear();
      ACTIVE_TEST_ID = TEST_ID || null;
      normalHasAllocations = false;
    } finally {
      if (loaderCtl) loaderCtl.hide();
    }

    let appliedFromUrl = false;
    if (DEV) {
      try {
        if (rawVid !== null) {
          const chosen = resolveVariantFromParam(rawVid);
          if (chosen !== undefined) {
            if (CHOICE_TTL_MS > 0) setStickyChoice(chosen);
            await applyVariantInternal(chosen);
            appliedFromUrl = true;
            if (DEBUG_ANALYTICS)
              console.log('[AB][dev] Applied from URL vid:', rawVid, '→', chosen);
          } else if (DEBUG_ANALYTICS) {
            console.warn('[AB][dev] URL vid not found among variants:', rawVid);
          }
        }
      } catch (e) {
        console.warn('[AB][dev] Failed to resolve vid from URL:', e);
      }
    }

    if (DEV) {
      if (!appliedFromUrl) {
        await chooseAndApplyStartupVariant();
      }
    } else {
      if (normalHasAllocations && currentAllocations && currentAllocations.length) {
        await applyCurrentAllocations();
      } else {
        await chooseAndApplyStartupVariant();
      }
    }

    if (!DEV) {
      wireAutoTracking();
    }

    if (typeof trackPageview === 'function') {
      try {
        trackPageview();
      } catch (e) {
        dbg('pageviewTrack', e);
      }
    }

    if (DEV) {
      try {
        buildDevSwitcher();
      } catch (e) {
        console.warn('[AB] Dev switcher failed:', e);
      }
    }
  })();
})();
