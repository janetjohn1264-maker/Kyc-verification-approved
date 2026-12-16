# SomPDF Automatic Visit Unlock Integration

This KYCApproved app hosts the SomPDF background visit verification script at `/sompdf-kyc-return.js` (`public/sompdf-kyc-return.js`).

Because `https://sompdf.com/` is deployed on its own domain outside this repository, include this single `<script>` tag before `</body>` (or in `<head>`) on `https://sompdf.com/`:

```html
<script src="https://<YOUR-KYC-DOMAIN>/sompdf-kyc-return.js" defer></script>
```

### How It Works
- Regular visitors arriving directly on `sompdf.com` experience the normal SomPDF homepage with nothing shown.
- When a logged-in user clicks **Save PNG**, **Download**, or **Print** on KYCApproved:
  1. KYCApproved opens `https://sompdf.com/` in a new browser tab with a short-lived (`5 minute`), single-use signed session while keeping the original KYCApproved tab open with the user's selected document and uploaded data preserved.
  2. The normal SomPDF homepage stays completely visible and interactive (no Return button or replacement timer page). A small bottom-right corner badge shows the 10-second verification countdown while SomPDF is visible.
  3. After 10 seconds of active visit time, `sompdf-kyc-return.js` notifies KYCApproved's backend (`/api/visit-unlock/sompdf-finish`), which validates timestamps, session binding, single-use status, and origin, then marks the user's session unlocked on the server.
  4. The original KYCApproved tab polls `/api/visit-unlock/status` (and re-checks immediately on `focus` / `visibilitychange`), automatically unlocking **Save PNG**, **Download**, and **Print** without requiring a Return button or manual reload.

### Optional Environment Variables (`.env`)
- `KYC_ALLOWED_RETURN_ORIGINS` — comma-separated list of trusted KYCApproved origins.
- `SOMPDF_ALLOWED_ORIGINS` — optional additional SomPDF origins (`https://sompdf.com` and `https://www.sompdf.com` are allowlisted by default).
