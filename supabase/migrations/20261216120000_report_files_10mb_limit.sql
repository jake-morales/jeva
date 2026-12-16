-- Lower the per-file upload limit on report files from 20 MB to 10 MB.
-- Storage rejects larger objects before any policy runs; the client checks
-- the same limit (src/lib/uploads.ts) so users see the error before uploading.
update storage.buckets
set file_size_limit = 10 * 1024 * 1024 -- 10 MB
where id = 'report-files';
