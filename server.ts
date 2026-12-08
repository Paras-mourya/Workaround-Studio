import 'reflect-metadata';
import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { AppModule } from './src/backend/app.module.ts';
import { createResponseCompressionMiddleware } from './src/backend/shared/http/compression.middleware.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;

async function bootstrap(): Promise<void> {
  const expressApp = express();
  expressApp.set('trust proxy', 1);

  expressApp.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    }),
  );
  expressApp.use(cookieParser());
  expressApp.use(express.json({ limit: '1mb' }));
  expressApp.use(
    '/api',
    createResponseCompressionMiddleware({
      thresholdBytes: 512,
      brotliQuality: 4,
      gzipLevel: 6,
    }),
  );

  const nestApp = await NestFactory.create(
    AppModule,
    new ExpressAdapter(expressApp),
    {
      logger: ['error', 'warn', 'log'],
      bodyParser: false,
    },
  );

  nestApp.setGlobalPrefix('api/v1');
  await nestApp.init();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    expressApp.use((req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        return next();
      }
      return vite.middlewares(req, res, next);
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    expressApp.use(express.static(distDir));
    expressApp.get('*', (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        return next();
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  expressApp.listen(PORT, '0.0.0.0', () => {
    console.log(`Threadline NestJS Modular Monolith listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server bootstrap failure:', err);
  process.exit(1);
});
