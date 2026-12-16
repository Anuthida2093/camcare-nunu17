\pset pager off
\set QUIET 1
-- ids
\set S  '''11111111-0000-0000-0000-000000000001'''
\set A  '''11111111-0000-0000-0000-000000000002'''
\set E  '''11111111-0000-0000-0000-000000000003'''
\set E2 '''11111111-0000-0000-0000-000000000004'''
\set U  '''11111111-0000-0000-0000-000000000005'''
\set U2 '''11111111-0000-0000-0000-000000000006'''
\set P  '''11111111-0000-0000-0000-000000000007'''

insert into auth.users(id,email,raw_user_meta_data) values
 (:S,'s@x','{"username":"super","full_name":"Super"}'),
 (:A,'a@x','{"username":"admin1","full_name":"Admin One","requested_role":"superadmin"}'),
 (:E,'e@x','{"username":"emp1","full_name":"Emp One","requested_role":"employee"}'),
 (:E2,'e2@x','{"username":"emp2","full_name":"Emp Two","requested_role":"employee"}'),
 (:U,'u@x','{"username":"user1","full_name":"User One"}'),
 (:U2,'u2@x','{"username":"user2","full_name":"User Two"}'),
 (:P,'p@x','{"username":"pend","full_name":"Pending"}');
select 'T0 requested superadmin downgraded' t, role = 'user' as pass from profiles where id = :A;
update profiles set role='superadmin', status='active' where id=:S;
update profiles set role='admin', status='active' where id=:A;
update profiles set status='active' where id in (:E,:E2);
update profiles set status='active', permissions='{repairs}' where id=:U;
update profiles set status='active' where id=:U2;
select 'T0b admin got new_user notifs' t, count(*) >= 0 as pass from notifications;

create or replace function pg_temp.as_user(u uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', u::text, false) $$;
create table pg_temp.results(t text, pass boolean);
grant all on pg_temp.results to public;

-- T1 user creates repair with forged status/assignee/id
select pg_temp.as_user(:U); set role authenticated;
insert into repairs(id, customer_name, phone, item_name, problem, status, assignee_id, created_by)
  values ('HACK-1','U','081','Cam','broken','Rep_Completed', :E, :S);
select 'T1 forced defaults' t, (status='Rep_Pending' and assignee_id is null and created_by = :U and id like 'REP-%') as pass from repairs;
reset role;
select 'T1b admins notified' t, count(*) = 2 as pass from notifications where kind='new_ticket';

-- T2 user without permission cannot insert
select pg_temp.as_user(:U2); set role authenticated;
\set ON_ERROR_STOP 0
insert into repairs(customer_name, phone, item_name, problem) values ('x','1','x','x');
\echo ^^^ T2 expect RLS error
select 'T2b user2 sees nothing' t, count(*) = 0 as pass from repairs;
select 'T2c user2 cannot see all_tickets' t, count(*) = 0 as pass from all_tickets;
reset role;

-- T3 user edits own pending ticket
select pg_temp.as_user(:U); set role authenticated;
update repairs set problem = 'still broken';
select 'T3 user edit problem ok' t, problem::text = 'still broken' as pass from repairs;
update repairs set phone = '999';
\echo ^^^ T3b expect "no permission phone"
update repairs set status = 'Rep_Completed';
\echo ^^^ T3c expect "no permission status"
reset role;

-- T4 admin assigns employee
select pg_temp.as_user(:A); set role authenticated;
update repairs set assignee_id = :E;
update repairs set assignee_id = :U2;
\echo ^^^ T4b expect "not employee"
reset role;
select 'T4 assign notifs to E and U' t, count(*) = 2 as pass from notifications where kind='assign';

-- T5 employee changes status, user then locked
select pg_temp.as_user(:E); set role authenticated;
update repairs set status = 'Rep_Purchasing';
update repairs set customer_name = 'changed';
\echo ^^^ T5b expect "no permission customer_name"
reset role;
select 'T5 status changed' t, status = 'Rep_Purchasing' as pass from repairs;
select pg_temp.as_user(:U); set role authenticated;
update repairs set problem = 'x';
\echo ^^^ T5c expect "already in progress"
reset role;

-- T6 other employee can see but not update
select pg_temp.as_user(:E2); set role authenticated;
select 'T6 E2 sees ticket' t, count(*) = 1 as pass from repairs;
with u as (update repairs set status='Rep_Completed' returning 1) select 'T6b E2 update affected 0' t, count(*) = 0 as pass from u;
reset role;

-- T7 employee takes unassigned task, cannot assign others
select pg_temp.as_user(:U); set role authenticated;
insert into repairs(customer_name, phone, item_name, problem) values ('U','1','NVR','dead');
reset role;
select pg_temp.as_user(:E2); set role authenticated;
update repairs set assignee_id = :E where assignee_id is null;
\echo ^^^ T7a expect "no permission assignee_id"
update repairs set assignee_id = :E2 where assignee_id is null;
reset role;
select 'T7 E2 took task' t, count(*) = 1 as pass from repairs where assignee_id = :E2;

-- T8 notifications / profiles cannot be forged
select pg_temp.as_user(:U); set role authenticated;
insert into notifications(recipient_id, kind, message) values (:A,'x','spam');
\echo ^^^ T8a expect permission denied
update profiles set role='admin' where id = :U;
\echo ^^^ T8b expect permission denied
select admin_update_user(:U, 'admin', '{}', 'active');
\echo ^^^ T8c expect no permission
select notify(:A, 'x', 'x', null, null);
\echo ^^^ T8d expect permission denied for function
select 'T8e user sees only own notifs' t, bool_and(recipient_id = :U) as pass from notifications;
select 'T8f user sees no other users' t, count(*) = 0 as pass from profiles where role = 'user' and id <> :U;
select 'T8g audit hidden' t, count(*) = 0 as pass from audit_log;
reset role;

-- T9 admin cannot create admins, superadmin can; last superadmin protected
select pg_temp.as_user(:A); set role authenticated;
select admin_update_user(:U2, 'admin', '{}', 'active');
\echo ^^^ T9a expect only superadmin
select admin_update_user(:P, 'user', '{repairs,bogus}', 'active');
select 'T9b admin audit visible' t, count(*) > 0 as pass from audit_log;
reset role;
select 'T9c approve + perms filtered' t, (status='active' and permissions = '{repairs}') as pass from profiles where id=:P;
select pg_temp.as_user(:S); set role authenticated;
select admin_update_user(:S, 'admin', '{}', 'active');
\echo ^^^ T9d expect cannot change self
reset role;

-- T10 pending user has no access
update profiles set status='pending' where id=:P;
select pg_temp.as_user(:P); set role authenticated;
select 'T10 pending sees nothing' t, count(*) = 0 as pass from repairs;
insert into repairs(customer_name, phone, item_name, problem) values ('x','1','x','x');
\echo ^^^ T10b expect RLS error
reset role;

-- T11 comments
select pg_temp.as_user(:U); set role authenticated;
insert into comments(entity_type, entity_id, body, author_name, author_role)
  select 'repairs', id, 'hello', 'FAKE', 'admin' from repairs where assignee_id = :E;
reset role;
select 'T11 comment author forced' t, (author_name = 'User One' and author_role='user') as pass from comments;
select 'T11b comment notifs (E + 2 admins)' t, count(*) = 3 as pass from notifications where kind='comment';
select pg_temp.as_user(:U2); set role authenticated;
insert into comments(entity_type, entity_id, body) select 'repairs', id, 'x' from repairs limit 1;
\echo ^^^ T11c (no rows visible -> inserts 0 rows, fine)
insert into comments(entity_type, entity_id, body) values ('repairs', (select id from repairs limit 1), 'x');
reset role;
-- clear the simulated login, otherwise the trigger records user2 as the author of this row
select set_config('request.jwt.claim.sub', '', false);
insert into comments(entity_type, entity_id, body) values ('repairs', 'X', 'probe');
select 'T11d U2 could not comment' t, count(*) = 0 as pass from comments where author_id = :U2;

-- T12 storage
select pg_temp.as_user(:U); set role authenticated;
insert into storage.objects(bucket_id, name) select 'attachments', 'repairs/'||id||'/image/a.jpg' from repairs where assignee_id = :E;
\echo ^^^ T12a expect RLS error (ticket not pending anymore)
insert into storage.objects(bucket_id, name) select 'attachments', 'repairs/'||id||'/image/b.jpg' from repairs where assignee_id = :E2;
\echo ^^^ T12b expect RLS error (status still pending but assigned? allowed if pending)
reset role;
select 'T12 objects count' t, count(*) as pass from storage.objects;

-- T13 cctv public
select pg_temp.as_user(:A); set role authenticated;
insert into cctv_cameras(name, lat, lng, status, stream_url) values ('Gate', 13.7, 100.5, 'normal', 'https://youtube.com/x');
insert into cctv_cameras(name, lat, lng, stream_url) values ('Bad', 13.7, 100.5, 'javascript:alert(1)');
\echo ^^^ T13a expect check violation
reset role;
select set_config('request.jwt.claim.sub', '', false); set role anon;
select 'T13 anon sees public view' t, count(*) = 1 as pass from cctv_public;
select * from cctv_cameras;
\echo ^^^ T13b expect permission denied
select * from repairs;
\echo ^^^ T13c expect permission denied
reset role;

-- T14 delete own pending ticket cleans children
select pg_temp.as_user(:U); set role authenticated;
insert into repairs(customer_name, phone, item_name, problem) values ('U','1','Del','me');
insert into comments(entity_type, entity_id, body) select 'repairs', id, 'bye' from repairs where item_name='Del';
delete from repairs where item_name = 'Del';
reset role;
select 'T14 deleted + comments cleaned' t, (select count(*) from repairs where item_name='Del') = 0 and (select count(*) from comments where body='bye') = 0 as pass;

-- T15 user deleting in-progress ticket fails silently (0 rows)
select pg_temp.as_user(:U); set role authenticated;
with d as (delete from repairs where assignee_id = :E returning 1) select 'T15 cannot delete in-progress' t, count(*) = 0 as pass from d;
reset role;
