-- DEMO ONLY (database dentalis_demo): spreads synthetic invoices/payments over the last 6 months so analytics charts have history.
-- Never run against a real database.
WITH n AS (SELECT "Id", (row_number() OVER (ORDER BY "Id") - 1) % 6 AS m FROM "Invoices" WHERE "IssuedAt" IS NOT NULL)
UPDATE "Invoices" i SET "IssuedAt" = i."IssuedAt" - make_interval(months => n.m::int), "CreatedAt" = i."CreatedAt" - make_interval(months => n.m::int)
FROM n WHERE i."Id" = n."Id";
UPDATE "Payments" p SET "CreatedAt" = i."IssuedAt" + interval '1 hour'
FROM "Invoices" i WHERE p."InvoiceId" = i."Id" AND p."CreatedAt" < now() + interval '1 day';
