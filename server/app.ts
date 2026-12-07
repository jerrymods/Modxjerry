import express from 'express';
import cookieParser from 'cookie-parser';
import { authRouter } from './routes/auth.ts';
import { panelsRouter } from './routes/panels.ts';
import { keysRouter } from './routes/keys.ts';
import { staffRouter } from './routes/staffAndResellers.ts';
import { appsRouter, resourcesPublicRouter } from './routes/appsAndResources.ts';
import { publicRouter } from './routes/publicApi.ts';

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '256kb' }));
  app.use(cookieParser());

  // Security headers (no X-Frame-Options: DENY so AI Studio preview iframe works seamlessly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use('/api/auth', authRouter);
  app.use('/api/resources', resourcesPublicRouter);
  app.use('/api', publicRouter);
  app.use('/api/panels', panelsRouter);
  app.use('/api/keys', keysRouter);
  app.use('/api', staffRouter);
  app.use('/api', appsRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      void err;
      res.status(500).json({ error: 'Unexpected server error' });
    }
  );

  return app;
}
