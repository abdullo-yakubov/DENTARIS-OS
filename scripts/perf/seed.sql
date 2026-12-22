-- Synthetic load data for a SCRATCH copy of the schema (never the real DB). No real people: names are generated tokens.
-- Scale: 100k patients, 300k appointments (10 synthetic dentists), 150k invoices, 300k lines, 100k payments.
\set ON_ERROR_STOP on
create temp table ctx as select c."Id" clinic, c."OrganizationId" org from "Clinics" c limit 1;
insert into "Patients" ("Id","OrganizationId","ClinicId","Number","LastName","FirstName","MiddleName","BirthDate","Sex","Phone","Email","Address","Note","IsArchived","SearchText","CreatedAt","UpdatedAt")
select gen_random_uuid(), org, clinic, 1000000+g, 'Lastname'||g, 'First'||(g%500), 'Mid'||(g%50), date '1950-01-01' + (g%25000), 'Male',
       '+9929'||lpad((g%100000000)::text,8,'0'), null, null, null, false,
       lower('Lastname'||g||' First'||(g%500)||' Mid'||(g%50)||' +9929'||lpad((g%100000000)::text,8,'0')), now(), now()
from ctx, generate_series(1,100000) g;
create temp table pp as select "Id" id, row_number() over (order by "Number") rn from "Patients" where "Number" >= 1000000;
create temp table dd as select gen_random_uuid() id, g from generate_series(0,9) g;
insert into "Appointments" ("Id","OrganizationId","ClinicId","PatientId","DentistId","StartsAt","EndsAt","Status","Reason","CreatedAt","UpdatedAt")
select gen_random_uuid(), org, clinic, pp.id, dd.id, s, s + interval '30 minutes', 'Scheduled', 'Perf', now(), now()
from ctx, pp, generate_series(0,2) k, dd,
     lateral (select timestamptz '2026-01-01 00:00+00' + ((((pp.rn-1)/10) + k*10000) * interval '30 minutes') s) t
where dd.g = (pp.rn-1) % 10;
insert into "Invoices" ("Id","OrganizationId","Number","PatientId","Currency","Status","Total","CreatedById","IssuedAt","LedgerVersion","CreatedAt","UpdatedAt")
select gen_random_uuid(), org, 1000000+row_number() over (), pp.id, 'TJS', 'Issued', 200, gen_random_uuid(), now(), 1, now(), now()
from ctx, pp, generate_series(1,2) k where (pp.rn % 4) <> 0 or k = 1;
insert into "InvoiceLines" ("Id","OrganizationId","InvoiceId","Description","Quantity","UnitPrice","Tooth","CreatedAt","UpdatedAt")
select gen_random_uuid(), "OrganizationId", i."Id", 'Line '||n, 1, 100, 11, now(), now() from "Invoices" i, generate_series(1,2) n where i."Number" >= 1000000;
insert into "Payments" ("Id","OrganizationId","InvoiceId","Kind","Amount","Method","IdempotencyKey","RecordedById","CreatedAt","UpdatedAt")
select gen_random_uuid(), "OrganizationId", "Id", 'Payment', 100, 'Cash', 'perf-'||"Id", gen_random_uuid(), now(), now() from "Invoices" where "Number" >= 1000000 and "Number" % 3 = 0 limit 100000;
analyze;
select (select count(*) from "Patients") patients, (select count(*) from "Appointments") appts, (select count(*) from "Invoices") invoices, (select count(*) from "InvoiceLines") lines, (select count(*) from "Payments") payments;
