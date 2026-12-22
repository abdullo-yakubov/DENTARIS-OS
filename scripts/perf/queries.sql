-- Query shapes mirror the application's EF queries (org filter from the tenant global filter). Run on the seeded scratch DB.
\set org '(select "OrganizationId" from "Clinics" limit 1)'
\echo Q1 patient search (trigram LIKE, selective)
explain (analyze) select * from "Patients" where "OrganizationId"=:org and "SearchText" like '%lastname50123%' order by "LastName","FirstName" limit 50;
\echo Q2 patient search (common token, many hits)
explain (analyze) select * from "Patients" where "OrganizationId"=:org and "SearchText" like '%first42%' order by "LastName","FirstName" limit 50;
\echo Q3 patient list page 1
explain (analyze) select * from "Patients" where "OrganizationId"=:org and not "IsArchived" order by "LastName","FirstName" limit 50;
\echo Q4 patient list deep page (offset 50000)
explain (analyze) select * from "Patients" where "OrganizationId"=:org and not "IsArchived" order by "LastName","FirstName" limit 50 offset 50000;
\echo Q5 schedule: one day, all dentists
explain (analyze) select * from "Appointments" where "OrganizationId"=:org and "StartsAt"<'2026-06-02' and "EndsAt">'2026-06-01' order by "StartsAt";
\echo Q6 schedule: one day, one dentist
explain (analyze) select a.* from "Appointments" a where a."OrganizationId"=:org and a."StartsAt"<'2026-06-02' and a."EndsAt">'2026-06-01' and a."DentistId"=(select "DentistId" from "Appointments" limit 1) order by a."StartsAt";
\echo Q7 patient invoices
explain (analyze) select * from "Invoices" where "OrganizationId"=:org and "PatientId"=(select "PatientId" from "Invoices" limit 1) order by "Number" desc;
\echo Q8 invoice with lines and payments
explain (analyze) select i.*, (select count(*) from "InvoiceLines" l where l."InvoiceId"=i."Id"), (select coalesce(sum("Amount"),0) from "Payments" p where p."InvoiceId"=i."Id") from "Invoices" i where i."Number"=1000500 and i."OrganizationId"=:org;
