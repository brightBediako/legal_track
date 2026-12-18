"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LogChannelAdapter = void 0;
const common_1 = require("@nestjs/common");
class LogChannelAdapter {
    constructor(channel) {
        this.channel = channel;
        this.provider = 'log';
        this.logger = new common_1.Logger(`Messaging:${channel}`);
    }
    async send(message) {
        this.logger.log(`[not sent: log provider] to=${message.to} subject="${message.subject}"`);
        return {};
    }
}
exports.LogChannelAdapter = LogChannelAdapter;
