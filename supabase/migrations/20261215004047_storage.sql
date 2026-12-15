-- Private Storage bucket for report files.
-- Object path: {organization_id}/{report_id}/{kind}/{file_name}

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'report-files',
  'report-files',
  false,
  20 * 1024 * 1024, -- 20 MB
  array[
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', -- .docx
    'application/msword',                                                      -- .doc
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',       -- .xlsx
    'application/vnd.ms-excel',                                                -- .xls
    'text/csv',
    'application/pdf'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Read: staff see every file; partners see their organization's folder.
create policy "report-files: read by staff or owning org"
on storage.objects for select
to authenticated
using (
  bucket_id = 'report-files'
  and (
    (select private.is_staff())
    or (storage.foldername(name))[1] = (select private.current_org_id())::text
  )
);

-- Upload: partners only, into their org folder, for a report still in draft.
create policy "report-files: partners upload to their drafts"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'report-files'
  and (select private.current_app_role()) = 'partner'
  and (storage.foldername(name))[1] = (select private.current_org_id())::text
  and exists (
    select 1 from public.reports r
    where r.id::text = (storage.foldername(name))[2]
      and r.organization_id = (select private.current_org_id())
      and r.status = 'submitting'
  )
);

-- Delete: partners can remove files from their own drafts.
create policy "report-files: partners delete from their drafts"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'report-files'
  and (select private.current_app_role()) = 'partner'
  and (storage.foldername(name))[1] = (select private.current_org_id())::text
  and exists (
    select 1 from public.reports r
    where r.id::text = (storage.foldername(name))[2]
      and r.organization_id = (select private.current_org_id())
      and r.status = 'submitting'
  )
);
