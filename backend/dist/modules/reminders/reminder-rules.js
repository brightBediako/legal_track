"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HOUR_MS = exports.DAY_MS = void 0;
exports.dueCourtDateOffset = dueCourtDateOffset;
exports.relativeDays = relativeDays;
exports.clientUpdatePeriod = clientUpdatePeriod;
exports.staleBucket = staleBucket;
exports.formatDate = formatDate;
exports.normalizeFrequency = normalizeFrequency;
exports.DAY_MS = 24 * 60 * 60 * 1000;
exports.HOUR_MS = 60 * 60 * 1000;
function dueCourtDateOffset(now, courtDate, offsetsDays) {
    const remaining = courtDate.getTime() - now.getTime();
    if (remaining <= 0)
        return null;
    const reached = offsetsDays
        .filter((d) => Number.isFinite(d) && d > 0)
        .filter((d) => remaining <= d * exports.DAY_MS);
    return reached.length ? Math.min(...reached) : null;
}
function relativeDays(now, target) {
    const days = Math.ceil((target.getTime() - now.getTime()) / exports.DAY_MS);
    if (days <= 0)
        return 'today';
    if (days === 1)
        return 'tomorrow';
    return `in ${days} days`;
}
function clientUpdatePeriod(now, frequency) {
    if (frequency === 'monthly') {
        return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    }
    if (frequency === 'weekly') {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
        const dayNum = d.getUTCDay() || 7;
        d.setUTCDate(d.getUTCDate() + 4 - dayNum);
        const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
        const week = Math.ceil(((d.getTime() - yearStart.getTime()) / exports.DAY_MS + 1) / 7);
        return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
    }
    return null;
}
function staleBucket(now, days) {
    return Math.floor(now.getTime() / (days * exports.DAY_MS));
}
function formatDate(date, timeZone, withTime = false) {
    try {
        return new Intl.DateTimeFormat('en-GB', {
            timeZone,
            dateStyle: 'medium',
            ...(withTime ? { timeStyle: 'short' } : {}),
        }).format(date);
    }
    catch {
        return new Intl.DateTimeFormat('en-GB', {
            timeZone: 'UTC',
            dateStyle: 'medium',
            ...(withTime ? { timeStyle: 'short' } : {}),
        }).format(date);
    }
}
function normalizeFrequency(raw) {
    return raw === 'monthly' || raw === 'off' ? raw : 'weekly';
}
