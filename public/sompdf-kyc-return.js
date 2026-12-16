(function () {
  'use strict';

  var STORAGE_KEY = 'sompdf_kyc_return_session_v1';
  var REQUIRED_MS_DEFAULT = 10000;
  var ROOT_ID = 'sompdf-kyc-return-root';

  function isSafeApiOrigin(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      var u = new URL(rawUrl.trim());
      var isLocal =
        u.hostname === 'localhost' ||
        u.hostname === '127.0.0.1' ||
        u.hostname === '[::1]';
      return u.protocol === 'https:' || (u.protocol === 'http:' && isLocal);
    } catch (e) {
      return false;
    }
  }

  function isSafeReturnDestination(rawUrl) {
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

  function extractSessionContext() {
    var fallbackApi = inferKycApiFromScriptTag();
    var params = new URLSearchParams(window.location.search || '');
    var sessionId = (params.get('kyc_session') || '').trim();
    var visitToken = (params.get('kyc_visit') || '').trim();
    var returnUrl = (params.get('return_url') || '').trim();
    var kycApiRaw = (params.get('kyc_api') || fallbackApi || '').trim();

    if (visitToken && isSafeApiOrigin(kycApiRaw)) {
      var kycApiOrigin = new URL(kycApiRaw).origin;
      var prev = readSavedContext();
      var ctx = {
        sessionId: sessionId,
        visitToken: visitToken,
        returnUrl: isSafeReturnDestination(returnUrl) ? returnUrl : '',
        validatedReturnUrl: prev && prev.visitToken === visitToken ? prev.validatedReturnUrl || '' : '',
        kycApi: kycApiOrigin,
        arrivalToken: prev && prev.visitToken === visitToken ? prev.arrivalToken || '' : '',
        activeVisibleMs: prev && prev.visitToken === visitToken ? Number(prev.activeVisibleMs) || 0 : 0,
        returnRedirectUrl: prev && prev.visitToken === visitToken ? prev.returnRedirectUrl || '' : '',
        completed: Boolean(prev && prev.visitToken === visitToken && prev.completed)
      };
      saveContext(ctx);
      return ctx;
    }

    return readSavedContext();
  }

  function createWidgetUi(initialCtx) {
    var existing = document.getElementById(ROOT_ID);
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    var host = document.createElement('div');
    host.id = ROOT_ID;
    host.style.cssText =
      'position:fixed;top:0;left:0;right:0;z-index:2147483647;padding:12px 14px;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif;';

    var shadow = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent = [
      ':host{all:initial;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif;}',
      '*{box-sizing:border-box;}',
      '.wrap{max-width:740px;margin:0 auto;pointer-events:auto;background:linear-gradient(135deg,#ffffff 0%,#f0f7ff 55%,#ecfdf5 100%);border:1.5px solid #bfdbfe;border-radius:20px;box-shadow:0 22px 50px -14px rgba(13,38,88,0.32),0 4px 16px rgba(13,91,217,0.12);overflow:hidden;color:#0d2658;}',
      '.header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;background:linear-gradient(90deg,#0b2a66 0%,#0d5bd9 70%,#0f766e 100%);color:#ffffff;}',
      '.brand{display:flex;align-items:center;gap:10px;min-width:0;}',
      '.logo-box{width:38px;height:38px;border-radius:11px;background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.28);display:flex;align-items:center;justify-content:center;flex-shrink:0;}',
      '.brand-title{font-size:15px;font-weight:800;letter-spacing:-0.01em;line-height:1.15;margin:0;}',
      '.brand-sub{font-size:11px;font-weight:600;color:#dbeafe;margin:2px 0 0 0;}',
      '.min-btn{appearance:none;border:1px solid rgba(255,255,255,0.3);background:rgba(255,255,255,0.14);color:#ffffff;font-size:11px;font-weight:700;padding:6px 11px;border-radius:999px;cursor:pointer;white-space:nowrap;}',
      '.min-btn:hover{background:rgba(255,255,255,0.24);}',
      '.body{padding:16px 18px 18px;}',
      '.wrap.minimized .body{display:none;}',
      '.wrap.minimized .mini-bar{display:flex;}',
      '.mini-bar{display:none;align-items:center;justify-content:space-between;gap:10px;padding:10px 16px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;font-weight:700;}',
      '.top-row{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;}',
      '.copy{flex:1 1 260px;min-width:0;}',
      '.heading{margin:0;font-size:20px;font-weight:900;letter-spacing:-0.02em;color:#0b2454;line-height:1.2;}',
      '.tagline{margin:5px 0 0;font-size:13px;font-weight:600;color:#334155;line-height:1.45;}',
      '.timer-card{display:flex;align-items:center;gap:12px;background:#ffffff;border:1.5px solid #cbd5e1;border-radius:16px;padding:10px 16px;box-shadow:0 4px 12px rgba(15,23,42,0.06);flex-shrink:0;}',
      '.timer-num{font-size:32px;font-weight:900;line-height:1;font-variant-numeric:tabular-nums;color:#0d5bd9;min-width:54px;text-align:center;}',
      '.timer-num.done{color:#15803d;}',
      '.timer-meta{display:flex;flex-direction:column;gap:2px;}',
      '.timer-label{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;}',
      '.timer-sub{font-size:12px;font-weight:700;color:#0f172a;}',
      '.progress-shell{margin-top:14px;background:#e2e8f0;border-radius:999px;height:10px;overflow:hidden;width:100%;}',
      '.progress-fill{height:100%;width:0%;border-radius:999px;background:linear-gradient(90deg,#0d5bd9 0%,#16a34a 100%);transition:width 0.25s ease;}',
      '.status-box{margin-top:12px;padding:10px 13px;border-radius:12px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;font-size:13px;font-weight:700;display:flex;align-items:center;gap:8px;line-height:1.4;}',
      '.status-box.paused{background:#fffbeb;border-color:#fcd34d;color:#92400e;}',
      '.status-box.ready{background:#ecfdf5;border-color:#86efac;color:#14532d;}',
      '.status-box.error{background:#fef2f2;border-color:#fca5a5;color:#991b1b;}',
      '.actions{margin-top:14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;}',
      '.return-btn{flex:1 1 240px;min-height:48px;padding:12px 20px;border-radius:13px;border:none;font-size:14px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:9px;transition:transform 0.15s ease,box-shadow 0.15s ease,opacity 0.15s ease;}',
      '.return-btn:disabled{background:#cbd5e1;color:#475569;cursor:not-allowed;box-shadow:none;opacity:0.9;}',
      '.return-btn.enabled{background:linear-gradient(90deg,#16a34a 0%,#059669 100%);color:#ffffff;box-shadow:0 10px 24px -6px rgba(22,163,74,0.48);}',
      '.return-btn.enabled:hover{filter:brightness(1.06);transform:translateY(-1px);}',
      '.auto-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;flex-wrap:wrap;font-size:12px;font-weight:600;color:#475569;}',
      '.auto-toggle{display:inline-flex;align-items:center;gap:6px;cursor:pointer;user-select:none;}',
      '.cancel-auto{appearance:none;border:1px solid #cbd5e1;background:#ffffff;color:#334155;font-size:11px;font-weight:700;padding:4px 10px;border-radius:8px;cursor:pointer;}',
      '.hidden{display:none !important;}',
      '@media (max-width:540px){.header{padding:12px 14px;}.body{padding:14px;}.heading{font-size:17px;}.timer-card{width:100%;justify-content:space-between;}.return-btn{width:100%;}}'
    ].join('');

    var wrap = document.createElement('section');
    wrap.className = 'wrap';
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', 'SomPDF KYC Verification Return Timer');

    wrap.innerHTML = [
      '<div class="header">',
      '  <div class="brand">',
      '    <div class="logo-box" aria-hidden="true">',
      '      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">',
      '        <path d="M6 2H14L19 7V20C19 21.1 18.1 22 17 22H6C4.9 22 4 21.1 4 20V4C4 2.9 4.9 2 6 2Z" fill="#FFFFFF" fill-opacity="0.22" stroke="#FFFFFF" stroke-width="1.8"/>',
      '        <path d="M14 2V7H19" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
      '        <path d="M8.5 14.2L10.8 16.5L15.6 11.7" stroke="#86EFAC" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
      '      </svg>',
      '    </div>',
      '    <div>',
      '      <p class="brand-title">SomPDF</p>',
      '      <p class="brand-sub">Official PDF Toolkit &bull; KYC Verification Partner</p>',
      '    </div>',
      '  </div>',
      '  <button type="button" class="min-btn" id="sompdfMinBtn">Minimize</button>',
      '</div>',
      '<div class="mini-bar" id="sompdfMiniBar">',
      '  <span id="sompdfMiniText">SomPDF Timer: 10s remaining</span>',
      '  <button type="button" class="cancel-auto" id="sompdfExpandBtn">Show Panel</button>',
      '</div>',
      '<div class="body">',
      '  <div class="top-row">',
      '    <div class="copy">',
      '      <h1 class="heading">Welcome to SomPDF</h1>',
      '      <p class="tagline">Explore SomPDF — All Your PDF Tools in One Place.</p>',
      '    </div>',
      '    <div class="timer-card" aria-live="polite">',
      '      <div class="timer-num" id="sompdfCountdownNum">10s</div>',
      '      <div class="timer-meta">',
      '        <span class="timer-label">Visit Timer</span>',
      '        <span class="timer-sub" id="sompdfTimerSub">10 seconds required</span>',
      '      </div>',
      '    </div>',
      '  </div>',
      '  <div class="progress-shell" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="sompdfProgressTrack">',
      '    <div class="progress-fill" id="sompdfProgressFill"></div>',
      '  </div>',
      '  <div class="status-box" id="sompdfStatusBox">',
      '    <span id="sompdfStatusText">Preparing your return to KYC Verification.</span>',
      '  </div>',
      '  <div class="actions">',
      '    <button type="button" class="return-btn" id="sompdfReturnBtn" disabled aria-disabled="true">',
      '      <span>Return to KYC Verification</span>',
      '    </button>',
      '  </div>',
      '  <div class="auto-row">',
      '    <label class="auto-toggle">',
      '      <input type="checkbox" id="sompdfAutoRedirectToggle" />',
      '      <span>Automatically return after countdown completes</span>',
      '    </label>',
      '    <button type="button" class="cancel-auto hidden" id="sompdfCancelAutoBtn">Cancel Auto-Return</button>',
      '  </div>',
      '</div>'
    ].join('');

    shadow.appendChild(style);
    shadow.appendChild(wrap);

    var mountTarget = document.body || document.documentElement;
    mountTarget.appendChild(host);

    return {
      host: host,
      wrap: wrap,
      minBtn: shadow.getElementById('sompdfMinBtn'),
      expandBtn: shadow.getElementById('sompdfExpandBtn'),
      miniText: shadow.getElementById('sompdfMiniText'),
      countdownNum: shadow.getElementById('sompdfCountdownNum'),
      timerSub: shadow.getElementById('sompdfTimerSub'),
      progressTrack: shadow.getElementById('sompdfProgressTrack'),
      progressFill: shadow.getElementById('sompdfProgressFill'),
      statusBox: shadow.getElementById('sompdfStatusBox'),
      statusText: shadow.getElementById('sompdfStatusText'),
      returnBtn: shadow.getElementById('sompdfReturnBtn'),
      autoToggle: shadow.getElementById('sompdfAutoRedirectToggle'),
      cancelAutoBtn: shadow.getElementById('sompdfCancelAutoBtn')
    };
  }

  function startWidget() {
    var ctx = extractSessionContext();
    if (!ctx || !ctx.visitToken || !ctx.kycApi) {
      return;
    }

    var ui = createWidgetUi(ctx);
    var requiredMs = REQUIRED_MS_DEFAULT;
    var activeVisibleMs = Math.max(0, Number(ctx.activeVisibleMs) || 0);
    var lastTickAtMs = Date.now();
    var arrivalConfirmed = false;
    var finishing = false;
    var completed = Boolean(ctx.completed && ctx.returnRedirectUrl);
    var fatalError = '';
    var tickTimer = null;
    var autoRedirectSecondsLeft = 0;
    var autoRedirectTimer = null;

    ui.minBtn.addEventListener('click', function () {
      ui.wrap.classList.toggle('minimized');
      ui.minBtn.textContent = ui.wrap.classList.contains('minimized') ? 'Expand' : 'Minimize';
    });

    ui.expandBtn.addEventListener('click', function () {
      ui.wrap.classList.remove('minimized');
      ui.minBtn.textContent = 'Minimize';
    });

    function stopAutoRedirectCountdown() {
      if (autoRedirectTimer) {
        clearInterval(autoRedirectTimer);
        autoRedirectTimer = null;
      }
      autoRedirectSecondsLeft = 0;
      ui.cancelAutoBtn.classList.add('hidden');
    }

    ui.cancelAutoBtn.addEventListener('click', function () {
      stopAutoRedirectCountdown();
      ui.autoToggle.checked = false;
      ui.statusText.textContent = 'Countdown complete! Click "Return to KYC Verification" whenever you are ready.';
    });

    ui.returnBtn.addEventListener('click', function () {
      if (!completed || !ctx.returnRedirectUrl || !isSafeReturnDestination(ctx.returnRedirectUrl)) {
        return;
      }
      stopAutoRedirectCountdown();
      clearSavedContext();
      window.location.assign(ctx.returnRedirectUrl);
    });

    function beginAutoRedirectIfEnabled() {
      if (!ui.autoToggle.checked || !completed || !ctx.returnRedirectUrl || autoRedirectTimer) {
        return;
      }
      autoRedirectSecondsLeft = 3;
      ui.cancelAutoBtn.classList.remove('hidden');
      ui.statusText.textContent =
        'Verified! Returning to KYC Verification in ' + autoRedirectSecondsLeft + 's...';
      autoRedirectTimer = setInterval(function () {
        autoRedirectSecondsLeft -= 1;
        if (autoRedirectSecondsLeft <= 0) {
          stopAutoRedirectCountdown();
          clearSavedContext();
          window.location.assign(ctx.returnRedirectUrl);
          return;
        }
        ui.statusText.textContent =
          'Verified! Returning to KYC Verification in ' + autoRedirectSecondsLeft + 's...';
      }, 1000);
    }

    function render() {
      if (fatalError) {
        ui.statusBox.className = 'status-box error';
        ui.statusText.textContent = fatalError;
        ui.countdownNum.textContent = '--';
        ui.timerSub.textContent = 'Session invalid';
        ui.returnBtn.disabled = true;
        ui.returnBtn.setAttribute('aria-disabled', 'true');
        ui.returnBtn.className = 'return-btn';
        if (ctx.validatedReturnUrl && isSafeReturnDestination(ctx.validatedReturnUrl)) {
          ui.returnBtn.disabled = false;
          ui.returnBtn.setAttribute('aria-disabled', 'false');
          ui.returnBtn.className = 'return-btn enabled';
          ui.returnBtn.textContent = 'Return to KYC Verification (Restart)';
          ui.returnBtn.onclick = function () {
            clearSavedContext();
            window.location.assign(ctx.validatedReturnUrl);
          };
        }
        return;
      }

      var clampedActive = Math.max(0, Math.min(requiredMs, activeVisibleMs));
      var remainingMs = Math.max(0, requiredMs - clampedActive);
      var remainingSec = completed ? 0 : Math.ceil(remainingMs / 1000);
      var pct = completed ? 100 : Math.max(0, Math.min(100, Math.round((clampedActive / requiredMs) * 100)));

      ui.countdownNum.textContent = remainingSec + 's';
      ui.countdownNum.classList.toggle('done', completed);
      ui.progressFill.style.width = pct + '%';
      ui.progressTrack.setAttribute('aria-valuenow', String(pct));

      if (completed) {
        ui.timerSub.textContent = 'Verified';
        ui.miniText.textContent = 'SomPDF Visit Complete — Ready to Return';
        ui.statusBox.className = 'status-box ready';
        if (!autoRedirectTimer) {
          ui.statusText.textContent =
            'Visit verified! Click "Return to KYC Verification" to restore your document and unlock downloads.';
        }
        ui.returnBtn.disabled = false;
        ui.returnBtn.setAttribute('aria-disabled', 'false');
        ui.returnBtn.className = 'return-btn enabled';
        return;
      }

      ui.returnBtn.disabled = true;
      ui.returnBtn.setAttribute('aria-disabled', 'true');
      ui.returnBtn.className = 'return-btn';

      if (finishing) {
        ui.timerSub.textContent = 'Verifying session...';
        ui.miniText.textContent = 'Verifying SomPDF return session...';
        ui.statusBox.className = 'status-box';
        ui.statusText.textContent = 'Verifying your 10-second visit with KYC Verification...';
      } else if (document.hidden || document.visibilityState !== 'visible') {
        ui.timerSub.textContent = 'Paused at ' + remainingSec + 's';
        ui.miniText.textContent = 'Timer Paused (' + remainingSec + 's remaining)';
        ui.statusBox.className = 'status-box paused';
        ui.statusText.textContent =
          'Countdown paused while this tab is hidden. Keep SomPDF open to finish (' + remainingSec + 's left).';
      } else {
        ui.timerSub.textContent = remainingSec + 's remaining';
        ui.miniText.textContent = 'SomPDF Timer: ' + remainingSec + 's remaining';
        ui.statusBox.className = 'status-box';
        ui.statusText.textContent =
          'Preparing your return to KYC Verification. (' + remainingSec + 's remaining)';
      }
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
          returnUrl: ctx.returnUrl || '',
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
          if (
            result.ok &&
            result.data &&
            result.data.completed === true &&
            result.data.returnRedirectUrl &&
            isSafeReturnDestination(result.data.returnRedirectUrl)
          ) {
            completed = true;
            ctx.completed = true;
            ctx.returnRedirectUrl = result.data.returnRedirectUrl;
            if (result.data.validatedReturnUrl && isSafeReturnDestination(result.data.validatedReturnUrl)) {
              ctx.returnUrl = result.data.validatedReturnUrl;
              ctx.validatedReturnUrl = result.data.validatedReturnUrl;
            }
            saveContext(ctx);
            if (tickTimer) {
              clearInterval(tickTimer);
              tickTimer = null;
            }
            render();
            beginAutoRedirectIfEnabled();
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
            'Could not verify your visit session. Please return to KYC Verification and try again.';
          if (tickTimer) {
            clearInterval(tickTimer);
            tickTimer = null;
          }
          render();
        })
        .catch(function () {
          finishing = false;
          ui.statusBox.className = 'status-box paused';
          ui.statusText.textContent = 'Connection hiccup verifying return session. Retrying shortly...';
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
      if (completed) {
        render();
        return;
      }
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
          arrivalToken: ctx.arrivalToken || '',
          returnUrl: ctx.returnUrl || ''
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
              'Invalid or expired KYC return session.';
            render();
            return;
          }
          arrivalConfirmed = true;
          requiredMs = Number(result.data.requiredMs) || REQUIRED_MS_DEFAULT;
          if (result.data.arrivalToken) {
            ctx.arrivalToken = result.data.arrivalToken;
          }
          if (result.data.validatedReturnUrl && isSafeReturnDestination(result.data.validatedReturnUrl)) {
            ctx.returnUrl = result.data.validatedReturnUrl;
            ctx.validatedReturnUrl = result.data.validatedReturnUrl;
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
          fatalError = 'Unable to reach KYC Verification server. Please return and try again.';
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
    document.addEventListener('DOMContentLoaded', startWidget);
  } else {
    startWidget();
  }
})();
