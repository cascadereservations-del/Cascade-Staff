# staff-payment-proof: reading a staff pay request screenshot (mode `read_pay_request`)

Status: client ready in `pay/C_admin.js` (Mark as Paid, board 6). The server change is not in this repo. It is a release for the owner to build, test and deploy in the server project; nothing here is deployed by the app.

## Why

Mark as Paid on a staff pay request needs a screenshot, an amount and a 4 to 64 character reference, and `staff_pay_admin_settle_v1` refuses a screenshot or a reference that was used before. Nothing reads the screenshot yet, so the admin types both values. The `staff-payment-proof` edge function already reads a guest payment receipt in mode `read` (used by `record/R_payments.js`), but that mode is tied to a booking id. This adds a sibling mode tied to a staff pay request id.

## Request

Same call pattern as mode `read`: one POST to the `staff-payment-proof` function through `supabase.functions.invoke`, the user's own session in the Authorization header, parameters in headers, the picture as the raw body.

| Header | Value |
|---|---|
| `x-mode` | `read_pay_request` |
| `x-pay-request-id` | the staff pay request id (uuid), as returned by `staff_pay_admin_list_v1` |
| `x-receipt-filename` | the picked file name, printable ASCII only, at most 120 characters (informational) |
| `Content-Type` | `image/jpeg`, `image/png` or `image/webp` |

Body: the screenshot bytes as picked, at most 10 MB. The app sends only JPEG, PNG and WebP to this mode; a PDF or any other type is never sent.

## Who may call

Owner, admin and finance (the roles that may open Pay staff). The request must exist and be open (`requested` or `paying`). Anyone else gets `staff_access_denied`; an unknown or closed request gets `pay_request_not_found` or `pay_request_closed`.

## What the server does

1. Check the session, the role and the request, exactly as the settle RPC does.
2. Check the file: size, type and magic bytes, with the same checks as mode `read`.
3. Read it with the same reading code as mode `read` (the same model call, the same prompt and the same normalising of amount, reference, date and channel). Do not copy the code: call the shared function that mode `read` uses, so a fix to one is a fix to both.
4. Run the prior-use check the same way as mode `read` (image hash and normalised reference), and also look in the staff pay proofs (the screenshots and references `staff_pay_admin_settle_v1` has stored). A match on this same pay request is not reported.
5. Store nothing. No file, no row, no log line with the picture or the values. This mode only reads, like mode `read`.
6. Count it in the same hourly read limit as mode `read`.

## Response (200)

```
{
  "ok": true,
  "outcome": "read",
  "read": { "amount": 1235, "reference": "1234 5678 9012", "date": "2026-12-14", "channel": "Demo Bank" } | null,
  "note": null | "no_vision_key" | "ocr_failed",
  "prior_use": [ { "pay_request_id": "uuid", "ref": "DEMO0000", "match": "image" | "reference", "seen_at": "ISO time" } ]
}
```

Every field the reader cannot find is `null`, never 0 or an empty string. `prior_use` may also carry `booking_id` instead of `pay_request_id` when the match is a guest receipt; the app words both. `read` is `null` with a `note` when the picture could not be read.

## Errors

Non-2xx with `{ "ok": false, "error": "<code>" }`, the same envelope as mode `read`:

| Code | When |
|---|---|
| `authentication_required`, `invalid_or_expired_session` | no or bad session |
| `staff_access_denied` | not owner, admin or finance |
| `invalid_pay_request_id` | the header is missing or not a uuid |
| `pay_request_not_found`, `pay_request_closed` | unknown, paid or cancelled request |
| `file_required`, `file_too_large`, `unsupported_file_type`, `file_content_mismatch` | the same file checks as mode `read` |
| `too_many_reads` | the hourly read limit |
| `invalid_mode` | sent by a server that does not know this mode yet |

## How the app behaves

The app fills only empty fields (the amount it set from the request counts as empty until the admin types), labels each one "From screenshot", keeps it editable, and shows a warning when `prior_use` has an entry. Any error, a timeout, `invalid_mode` or a 404 changes nothing: the admin types the values as before, and Mark as Paid stays off until the amount and the reference are filled. The settle RPC still decides; this read never marks anything paid.

## Release

1. Add the mode to `staff-payment-proof` next to `read`, sharing its reading and prior-use code.
2. Test it against a demo request with a demo screenshot.
3. Deploy the function. No database change is needed for this mode.
