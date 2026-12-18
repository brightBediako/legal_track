"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createValidationPipe = createValidationPipe;
exports.corsOrigins = corsOrigins;
exports.configureApp = configureApp;
const common_1 = require("@nestjs/common");
function createValidationPipe() {
    return new common_1.ValidationPipe({
        whitelist: true,
        transform: true,
    });
}
function corsOrigins() {
    const raw = process.env.CORS_ORIGINS?.trim();
    if (!raw || raw === '*') {
        if (process.env.NODE_ENV === 'production') {
            console.warn('CORS_ORIGINS is unset in production; defaulting to reflect request origin');
        }
        return true;
    }
    return raw.split(',').map((o) => o.trim()).filter(Boolean);
}
function configureApp(app) {
    app.useGlobalPipes(createValidationPipe());
    app.enableCors({
        origin: corsOrigins(),
        credentials: true,
    });
    return app;
}
