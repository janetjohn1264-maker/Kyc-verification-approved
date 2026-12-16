# SomPDF Landing Countdown & Return Integration

This KYC Verification app hosts a self-contained SomPDF countdown & return widget at `/sompdf-kyc-return.js` (`public/sompdf-kyc-return.js`).

Because `https://sompdf.com/` is deployed on its own domain outside this repository, add the single `<script>` tag below before `</body>` (or in `<head>`) on `https://sompdf.com/`:

```html
<script src="https://<YOUR-KYC-VERIFICATION-DOMAIN>/sompdf-kyc-return.js" defer></script>
```

### How it behaves on `https://sompdf.com/`
- For regular visitors arriving directly on `sompdf.com`, it stays completely hidden and does nothing.
- For visitors arriving from KYC Verification (`?kyc_session=...&kyc_visit=...&return_url=...&kyc_api=...`), it:
  1. Validates the signed session with KYC Verification's `/api/visit-unlock/sompdf-arrive` endpoint (refresh-resilient).
  2. Displays **"Welcome to SomPDF"**, **"Explore SomPDF — All Your PDF Tools in One Place."**, a live **10s** countdown, progress bar, and **"Preparing your return to KYC Verification."**
  3. Enables **"Return to KYC Verification"** once 10 seconds complete and `/api/visit-unlock/sompdf-finish` issues a single-use return proof token.
  4. Returns the user to the server-validated KYC Verification URL (`?kyc_return_session=...&kyc_proof=...`), where KYC Verification redeems the proof once, unlocks **Save PNG / Download / Print**, and restores the visitor's country, document, fields, and uploaded photo.

### Optional Environment Variables (`.env`)
- `KYC_ALLOWED_RETURN_ORIGINS` — comma-separated list of trusted KYC Verification origins (in addition to the active request host and `APP_BASE_URL`).
- `SOMPDF_ALLOWED_ORIGINS` — optional additional SomPDF origins (`https://sompdf.com` and `https://www.sompdf.com` are always allowlisted by default).
