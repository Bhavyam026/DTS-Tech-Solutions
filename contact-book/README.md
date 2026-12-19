# DTS Contact Book (Free Cloudflare setup)

This folder is an independent app. It does not change the existing DTS website.

## Cloudflare setup (Free)
1. In Cloudflare Dashboard, create a **D1 SQL database** named `dts-contact-book` (Free plan).
2. Open its SQL Console and run all SQL in `schema.sql`.
3. Create a **new Pages project** from this GitHub repository. Choose branch `contact-book-free-cloudflare`, root directory `contact-book`, build command empty, output directory `/` (or leave default if Pages accepts it).
4. In Pages > Settings > Functions > D1 database bindings, add binding name `DB` and select `dts-contact-book`.
5. In Pages > Settings > Environment variables, add `ADMIN_PASSWORD` with a strong unique password. Add it for Production (and Preview only if needed). Save and redeploy.
6. Public directory is the project URL. Admin uses the same URL and clicks **Admin Login**. Share the public URL; do not share the admin password.
7. For first-time import, open browser developer console on the admin page after login and run:
```js
fetch('/api/seed',{method:'POST',headers:{'Content-Type':'application/json','X-Admin-Password':sessionStorage.getItem('dts_contact_admin')},body:JSON.stringify({contacts:INITIAL_DATA})})
```
The seed import only works when the database is empty. This prevents repeated imports.

## Security and duplicate handling
- Public GET access is read-only; all writes require the server-side ADMIN_PASSWORD.
- New/edited records are checked for duplicate GSTIN and normalized phone numbers.
- The D1 unique contact_keys table provides a second duplicate guard.
- Existing source rows are imported as-is; no records are silently merged or deleted.
- Export CSV is available to viewers.
