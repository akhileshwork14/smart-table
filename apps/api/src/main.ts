import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';

function requireEnv(name: string, minLen = 1): string {
  const v = process.env[name];
  if (!v || v.length < minLen) throw new Error(`Missing or too-short env var ${name}`);
  return v;
}

function assertProductionSafe() {
  if (process.env.NODE_ENV !== 'production') return;
  const problems: string[] = [];
  if (process.env.DEV_EXPOSE_SECRETS === 'true') problems.push('DEV_EXPOSE_SECRETS must not be true (it would leak OTPs and captcha answers)');
  if ((process.env.OTP_DELIVERY ?? 'smtp') === 'console') problems.push('OTP_DELIVERY=console is development only');
  if (!process.env.SMTP_URL || !process.env.MAIL_FROM) problems.push('SMTP_URL and MAIL_FROM are required to email login codes');
  if (problems.length) throw new Error('Unsafe production configuration:\n - ' + problems.join('\n - '));
}

async function bootstrap() {
  requireEnv('DATABASE_URL');
  requireEnv('JWT_ACCESS_SECRET', 32);
  requireEnv('PLATFORM_ADMIN_KEY', 32);
  assertProductionSafe();

  const app = await NestFactory.create(AppModule);
  // Behind a load balancer set TRUST_PROXY (e.g. 1) so rate limits and logs see the real client IP, not the proxy's.
  if (process.env.TRUST_PROXY) (app.getHttpAdapter().getInstance() as any).set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
  // Local QR menus are plain http on the LAN. Helmet's defaults would upgrade the
  // script and menu requests to https, so the phone stays on "Loading menu…".
  const localHttp = process.env.NODE_ENV !== 'production';
  app.use(helmet({
    strictTransportSecurity: localHttp ? false : undefined,
    contentSecurityPolicy: localHttp ? {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'upgrade-insecure-requests': null,
      },
    } : undefined,
  }));
  app.setGlobalPrefix('v1', {
    exclude: [
      { path: 't/:code/:token', method: RequestMethod.GET },
      { path: 'customer/menu.js', method: RequestMethod.GET },
      { path: 'customer/menu.css', method: RequestMethod.GET },
    ],
  });
  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  app.enableCors({ origin: origins, credentials: true });
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 3000));
}
bootstrap();
