(function () {
  'use strict';

  var STORAGE_KEY = 'sompdf_kyc_visit_session_v2';
  var REQUIRED_MS_DEFAULT = 10000;
  var BADGE_ID = 'sompdf-kyc-status-badge-root';

  function isSafeApiOrigin(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      var u = new URL(rawUrl.trim());
      var isLocal =
        u.hostname === 'localhost' ||
        u.hostname === '127.0.0.1' ||
        u.hostname === '[::1]';
      return (u.protocol === 'https:' || (u.protocol === 'http:' && isLocal)) && !u.username && !u.password;
    } catch (e) {
      return false;
    }
  }

  function inferKycApiFromScriptTag() {
    try {
      var current = document.currentScript;
      if (current && current.src && isSafeApiOrigin(current.src)) {
        return new URL(current.src).origin;
      }
      var scripts = document.querySelectorAll('script[src*="sompdf-kyc-return"]');
      for (var i = 0; i < scripts.length; i++) {
        if (scripts[i].src && isSafeApiOrigin(scripts[i].src)) {
          return new URL(scripts[i].src).origin;
        }
      }
    } catch (e) {}
    return '';
  }

  function readSavedContext() {
    try {
      var raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.visitToken || !parsed.kycApi) {
        return null;
      }
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function saveContext(ctx) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(ctx));
    } catch (e) {}
  }

  function clearSavedContext() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
  }

  function stripKycParamsFromAddressBar() {
    try {
      if (!window.location || !window.history || typeof window.history.replaceState !== 'function') {
        return;
      }
      var params = new URLSearchParams(window.location.search || '');
      var modified = false;
      ['kyc_session', 'kyc_visit', 'kyc_api', 'return_url', 'kyc_required'].forEach(function (key) {
        if (params.has(key)) {
          params.delete(key);
          modified = true;
        }
      });
      if (modified) {
        var qs = params.toString();
        var cleanUrl = (window.location.pathname || '/') + (qs ? '?' + qs : '') + (window.location.hash || '');
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch (e) {}
  }

  function extractSessionContext() {
    var fallbackApi = inferKycApiFromScriptTag();
    var params = new URLSearchParams(window.location.search || '');
    var sessionId = (params.get('kyc_session') || '').trim();
    var visitToken = (params.get('kyc_visit') || '').trim();
    var kycApiRaw = (params.get('kyc_api') || fallbackApi || '').trim();

    if (visitToken && isSafeApiOrigin(kycApiRaw)) {
      var kycApiOrigin = new URL(kycApiRaw).origin;
      var prev = readSavedContext();
      var sameVisit = Boolean(prev && prev.visitToken === visitToken);
      var ctx = {
        sessionId: sessionId,
        visitToken: visitToken,
        kycApi: kycApiOrigin,
        arrivalToken: sameVisit ? prev.arrivalToken || '' : '',
        activeVisibleMs: sameVisit ? Number(prev.activeVisibleMs) || 0 : 0,
        completed: Boolean(sameVisit && prev.completed)
      };
      stripKycParamsFromAddressBar();
      if (ctx.completed) {
        clearSavedContext();
        return null;
      }
      saveContext(ctx);
      return ctx;
    }

    var saved = readSavedContext();
    if (saved && saved.completed) {
      clearSavedContext();
      return null;
    }
    return saved;
  }

  // Subtle bottom-right non-blocking status badge so the normal SomPDF homepage stays 100% visible
  function createCornerBadge() {
    var existing = document.getElementById(BADGE_ID);
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    var host = document.createElement('div');
    host.id = BADGE_ID;
    host.style.cssText =
      'position:fixed;bottom:16px;right:16px;z-index:2147483647;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif;';

    var shadow = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent = [
      ':host{all:initial;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif;}',
      '*{box-sizing:border-box;}',
      '.badge{display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:14px;background:rgba(15,23,42,0.92);color:#ffffff;border:1px solid rgba(148,163,184,0.3);box-shadow:0 12px 28px -8px rgba(15,23,42,0.45);backdrop-filter:blur(8px);max-width:300px;}',
      '.badge.done{background:rgba(20,83,45,0.95);border-color:rgba(134,239,172,0.45);}',
      '.badge.paused{background:rgba(120,53,15,0.94);border-color:rgba(252,211,77,0.45);}',
      '.badge.error{background:rgba(127,29,29,0.94);border-color:rgba(252,165,165,0.45);}',
      '.sec{min-width:38px;height:30px;padding:0 8px;border-radius:9px;background:rgba(255,255,255,0.16);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;font-variant-numeric:tabular-nums;color:#ffffff;flex-shrink:0;}',
      '.meta{display:flex;flex-direction:column;gap:2px;min-width:0;}',
      '.title{font-size:12px;font-weight:700;line-height:1.25;margin:0;color:#ffffff;}',
      '.sub{font-size:11px;font-weight:500;line-height:1.25;margin:0;color:#cbd5e1;}',
      '.badge.done .sub{color:#dcfce7;}',
      '.bar-bg{margin-top:4px;width:100%;height:3px;border-radius:999px;background:rgba(255,255,255,0.2);overflow:hidden;}',
      '.bar-fill{height:100%;width:0%;border-radius:999px;background:#38bdf8;transition:width 0.25s ease;}',
      '.badge.done .bar-fill{background:#4ade80;}'
    ].join('');

    var card = document.createElement('div');
    card.className = 'badge';
    card.setAttribute('role', 'status');
    card.setAttribute('aria-live', 'polite');

    var secEl = document.createElement('div');
    secEl.className = 'sec';
    secEl.textContent = '10s';

    var meta = document.createElement('div');
    meta.className = 'meta';

    var titleEl = document.createElement('p');
    titleEl.className = 'title';
    titleEl.textContent = 'KYCApproved Visit Active';

    var subEl = document.createElement('p');
    subEl.className = 'sub';
    subEl.textContent = 'Keep SomPDF open for 10s to unlock automatically';

    var barBg = document.createElement('div');
    barBg.className = 'bar-bg';
    var barFill = document.createElement('div');
    barFill.className = 'bar-fill';
    barBg.appendChild(barFill);

    meta.appendChild(titleEl);
    meta.appendChild(subEl);
    meta.appendChild(barBg);

    card.appendChild(secEl);
    card.appendChild(meta);

    shadow.appendChild(style);
    shadow.appendChild(card);

    var mountTarget = document.body || document.documentElement;
    mountTarget.appendChild(host);

    return {
      host: host,
      card: card,
      secEl: secEl,
      titleEl: titleEl,
      subEl: subEl,
      barFill: barFill
    };
  }

  function startVisitVerification() {
    var ctx = extractSessionContext();
    if (!ctx || !ctx.visitToken || !ctx.kycApi) {
      return;
    }

    var ui = createCornerBadge();
    var requiredMs = REQUIRED_MS_DEFAULT;
    var activeVisibleMs = Math.max(0, Number(ctx.activeVisibleMs) || 0);
    var lastTickAtMs = Date.now();
    var arrivalConfirmed = false;
    var finishing = false;
    var completed = false;
    var fatalError = '';
    var tickTimer = null;

    function render() {
      if (fatalError) {
        ui.card.className = 'badge error';
        ui.secEl.textContent = '!';
        ui.titleEl.textContent = 'Session Verification Failed';
        ui.subEl.textContent = fatalError;
        ui.barFill.style.width = '0%';
        return;
      }

      var clampedActive = Math.max(0, Math.min(requiredMs, activeVisibleMs));
      var remainingMs = Math.max(0, requiredMs - clampedActive);
      var remainingSec = completed ? 0 : Math.ceil(remainingMs / 1000);
      var pct = completed ? 100 : Math.max(0, Math.min(100, Math.round((clampedActive / requiredMs) * 100)));
      ui.barFill.style.width = pct + '%';

      if (completed) {
        ui.card.className = 'badge done';
        ui.secEl.textContent = 'OK';
        ui.titleEl.textContent = 'KYCApproved Unlocked';
        ui.subEl.textContent = 'Your document is unlocked on your KYCApproved tab.';
        return;
      }

      if (finishing) {
        ui.card.className = 'badge';
        ui.secEl.textContent = '0s';
        ui.titleEl.textContent = 'Verifying Visit...';
        ui.subEl.textContent = 'Notifying KYCApproved server';
        return;
      }

      if (document.hidden || document.visibilityState !== 'visible') {
        ui.card.className = 'badge paused';
        ui.secEl.textContent = remainingSec + 's';
        ui.titleEl.textContent = 'Visit Paused';
        ui.subEl.textContent = 'Keep SomPDF visible (' + remainingSec + 's left)';
        return;
      }

      ui.card.className = 'badge';
      ui.secEl.textContent = remainingSec + 's';
      ui.titleEl.textContent = 'KYCApproved Unlock Timer';
      ui.subEl.textContent = 'Auto-unlocking in ' + remainingSec + 's while you browse SomPDF';
    }

    function finishVisitOnServer() {
      if (finishing || completed || fatalError) return;
      finishing = true;
      render();

      fetch(ctx.kycApi + '/api/visit-unlock/sompdf-finish', {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          'X-Kyc-Sompdf-Widget': '1'
        },
        body: JSON.stringify({
          sessionId: ctx.sessionId,
          visitToken: ctx.visitToken,
          arrivalToken: ctx.arrivalToken || '',
          activeVisibleMs: Math.round(activeVisibleMs)
        })
      })
        .then(function (res) {
          return res.json().catch(function () {
            return null;
          }).then(function (data) {
            return { ok: res.ok, status: res.status, data: data };
          });
        })
        .then(function (result) {
          finishing = false;
          if (result.ok && result.data && result.data.completed === true && result.data.unlocked === true) {
            completed = true;
            clearSavedContext();
            if (tickTimer) {
              clearInterval(tickTimer);
              tickTimer = null;
            }
            render();
            return;
          }

          if (result.data && typeof result.data.remainingMs === 'number' && result.data.remainingMs > 0) {
            activeVisibleMs = Math.max(0, requiredMs - result.data.remainingMs);
            lastTickAtMs = Date.now();
            ctx.activeVisibleMs = activeVisibleMs;
            saveContext(ctx);
            render();
            return;
          }

          fatalError =
            (result.data && result.data.error) ||
            'Session expired or already used. Return to KYCApproved to retry.';
          clearSavedContext();
          if (tickTimer) {
            clearInterval(tickTimer);
            tickTimer = null;
          }
          render();
        })
        .catch(function () {
          finishing = false;
          ui.card.className = 'badge paused';
          ui.titleEl.textContent = 'Connection Retry...';
          ui.subEl.textContent = 'Reconnecting to KYCApproved backend';
        });
    }

    function tick() {
      if (completed || fatalError || !arrivalConfirmed || finishing) {
        return;
      }
      var nowMs = Date.now();
      if (document.hidden || document.visibilityState !== 'visible') {
        lastTickAtMs = nowMs;
        render();
        return;
      }
      var delta = Math.max(0, Math.min(1000, nowMs - lastTickAtMs));
      lastTickAtMs = nowMs;
      activeVisibleMs = Math.min(requiredMs, activeVisibleMs + delta);
      ctx.activeVisibleMs = activeVisibleMs;
      saveContext(ctx);
      render();

      if (activeVisibleMs >= requiredMs) {
        finishVisitOnServer();
      }
    }

    function registerArrival() {
      fetch(ctx.kycApi + '/api/visit-unlock/sompdf-arrive', {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          'X-Kyc-Sompdf-Widget': '1'
        },
        body: JSON.stringify({
          sessionId: ctx.sessionId,
          visitToken: ctx.visitToken,
          arrivalToken: ctx.arrivalToken || ''
        })
      })
        .then(function (res) {
          return res.json().catch(function () {
            return null;
          }).then(function (data) {
            return { ok: res.ok, data: data };
          });
        })
        .then(function (result) {
          if (!result.ok || !result.data || result.data.valid !== true) {
            fatalError =
              (result.data && result.data.error) ||
              'Invalid or expired KYC unlock session.';
            clearSavedContext();
            render();
            return;
          }

          arrivalConfirmed = true;
          requiredMs = Number(result.data.requiredMs) || REQUIRED_MS_DEFAULT;
          if (result.data.arrivalToken) {
            ctx.arrivalToken = result.data.arrivalToken;
          }
          var serverElapsed = Math.max(0, Number(result.data.elapsedMs) || 0);
          activeVisibleMs = Math.max(0, Math.min(requiredMs, Math.min(activeVisibleMs || serverElapsed, serverElapsed)));
          if (serverElapsed > 0 && activeVisibleMs === 0) {
            activeVisibleMs = Math.min(requiredMs, serverElapsed);
          }
          lastTickAtMs = Date.now();
          ctx.activeVisibleMs = activeVisibleMs;
          saveContext(ctx);
          render();

          if (!tickTimer) {
            tickTimer = setInterval(tick, 250);
          }
          if (activeVisibleMs >= requiredMs) {
            finishVisitOnServer();
          }
        })
        .catch(function () {
          fatalError = 'Unable to reach KYCApproved verification backend.';
          render();
        });
    }

    document.addEventListener('visibilitychange', function () {
      lastTickAtMs = Date.now();
      render();
    });

    render();
    registerArrival();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startVisitVerification);
  } else {
    startVisitVerification();
  }
})();
