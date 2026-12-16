/**
 * Largest file a partner can attach to a report. The `report-files` bucket
 * enforces the same limit server-side (see the storage migrations), so keep
 * the two in step.
 */
export const MAX_UPLOAD_MB = 10
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
export const MAX_UPLOAD_LABEL = `${MAX_UPLOAD_MB} MB`
