import { INestApplication, ValidationPipe } from '@nestjs/common';

/**
 * Type-check request bodies against DTO classes and strip unknown fields.
 * Business rules (allowed statuses, required combos, etc.) stay in the services.
 */
export function createValidationPipe() {
  return new ValidationPipe({
    whitelist: true,
    transform: true,
  });
}

export function corsOrigins(): boolean | string | string[] {
  const raw = process.env.CORS_ORIGINS?.trim();
  if (!raw || raw === '*') {
    // Dev-friendly default; production should set explicit origins.
    if (process.env.NODE_ENV === 'production') {
      console.warn('CORS_ORIGINS is unset in production; defaulting to reflect request origin');
    }
    return true;
  }
  return raw.split(',').map((o) => o.trim()).filter(Boolean);
}

/** Shared by main.ts and the e2e tests so both run the same app configuration. */
export function configureApp(app: INestApplication) {
  app.useGlobalPipes(createValidationPipe());
  app.enableCors({
    origin: corsOrigins(),
    credentials: true,
  });
  return app;
}
