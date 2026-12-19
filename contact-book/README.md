# DTS Contact Book (Free Cloudflare setup)

This folder is an independent app. It does not change the existing DTS website.

## Cloudflare setup (Free)
1. In Cloudflare Dashboard, create a **D1 SQL database** named `dts-contact-book` (Free plan).
2. Open its SQL Console and run all SQL in `schema.sql`.
3. Create a **new Pages project** from this GitHub repository. Choose branch `contact-book-free-cloudflare`, root directory `contact-book`, build command empty, build output directory `.`.
4. In Pages > Settings > Functions > D1 database bindings, add binding name `DB` and select `dts-contact-book`.
5. In Pages > Settings > Environment variables, add `ADMIN_PASSWORD` with a strong unique password. Add it for Production (and Preview only if needed). Save and redeploy.
6. Public directory is the project URL. Admin uses the same URL and clicks **Admin Login**. Share the public URL; do not share the admin password.
7. Open the new Pages URL, click **Admin Login**, enter the password you set in step 5, then click **Import Original 40 Contacts**. This button is shown only while the database is empty and imports the original list once.
