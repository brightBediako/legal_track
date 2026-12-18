"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.POST_PUBLISH_EDITABLE_FIELDS = exports.HEARING_REPORT_STATUSES = void 0;
exports.toClientReport = toClientReport;
exports.lockedFields = lockedFields;
exports.summarize = summarize;
exports.HEARING_REPORT_STATUSES = ['draft', 'published'];
exports.POST_PUBLISH_EDITABLE_FIELDS = ['internalNotes'];
function toClientReport(report) {
    const { internalNotes: _internal, ...rest } = report;
    return rest;
}
function lockedFields(status, fields) {
    if (status !== 'published')
        return [];
    const allowed = new Set(exports.POST_PUBLISH_EDITABLE_FIELDS);
    return fields.filter((f) => !allowed.has(f));
}
function summarize(text, max = 160) {
    const flat = text.replace(/\s+/g, ' ').trim();
    return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
