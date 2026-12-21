# DTS Customer & Supplier Contact Book

This is a separate app in its own folder and branch. It does not modify the existing DTS website, AI Assistant, Product Catalogue, or the repository's `main` branch.

## Features
- Public, read-only contact directory with search, type filters, summary counts, and CSV export.
- Separate `/admin.html` page for password-protected add, edit, delete, and one-time original-data import.
- Shared Cloudflare D1 database; public and admin pages read the same records.
- Duplicate checks for normalized GST numbers, phone numbers, and company + address.
- Duplicate source records are preserved; records are never silently merged.
- The original 42 supplier/contact rows remain in `seed.js`. Incomplete source values (including truncated phone text) are retained as supplied, not guessed.

## Free Cloudflare deployment

1. In Cloudflare Dashboard, create a D1 database named `dts-contact-book` on the Free plan.
2. Open the D1 SQL Console and run the current `schema.sql`.
   - If you already ran the older schema from this project, run `migration-duplicate-keys.sql` first instead of recreating the database. It rebuilds only the duplicate-check index and preserves contact rows.
3. Create a new Cloudflare Pages project connected to this GitHub repository.
4. Select branch `contact-book-free-cloudflare` and set the root directory to `contact-book`.
5. Leave the build command empty and set the build output directory to `.`.
6. In Pages > Settings > Functions > D1 database bindings, add binding name `DB` and select `dts-contact-book`.
7. In Pages > Settings > Environment variables, add `ADMIN_PASSWORD` with a strong, unique password for Production. Save and redeploy.
8. Public URL is the Pages project URL. Admin URL is the same URL plus `/admin.html`.
9. Open the admin URL, choose Admin Login, enter the password, then click `Import Original 42 Contacts`. Import is allowed only when the database is empty.

## Important free-tier notes
Cloudflare's Free plan has usage quotas and limits; it is not unlimited. Check the current D1 and Pages limits in your Cloudflare dashboard before production use. No paid plan, card, or paid API is required by this code.

## Security and data notes
- Keep `ADMIN_PASSWORD` private; do not put it in GitHub or the HTML files.
- The public page intentionally displays all contact fields as read-only, as requested.
- Admin writes are checked on the server using the `X-Admin-Password` header.
- Duplicate detection blocks new conflicting add/edit operations and explains the matching field. The seed import preserves every original row, including any duplicate-key rows, so no source contact is silently removed.
