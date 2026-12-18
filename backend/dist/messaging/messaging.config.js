"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createChannelAdapter = createChannelAdapter;
exports.createChannelAdapters = createChannelAdapters;
exports.appPublicUrl = appPublicUrl;
const common_1 = require("@nestjs/common");
const channel_types_1 = require("./channel.types");
const log_channel_adapter_1 = require("./log-channel.adapter");
const logger = new common_1.Logger('MessagingConfig');
function createChannelAdapter(channel) {
    const key = `MESSAGING_${channel.toUpperCase()}_PROVIDER`;
    const provider = (process.env[key] ?? 'log').trim().toLowerCase();
    switch (provider) {
        case 'log':
            return new log_channel_adapter_1.LogChannelAdapter(channel);
        case 'disabled':
        case 'off':
        case 'none':
            return null;
        default:
            logger.warn(`${key}="${provider}" is not a known provider; channel disabled`);
            return null;
    }
}
function createChannelAdapters() {
    const adapters = new Map();
    for (const channel of channel_types_1.EXTERNAL_CHANNELS) {
        const adapter = createChannelAdapter(channel);
        if (adapter)
            adapters.set(channel, adapter);
    }
    return adapters;
}
function appPublicUrl() {
    const raw = process.env.APP_PUBLIC_URL?.trim();
    return raw ? raw.replace(/\/+$/, '') : undefined;
}
