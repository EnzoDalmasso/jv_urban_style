import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiRouter } from './routes/index.js';
import { HttpError } from './utils/httpError.js';

export const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'same-site' }
}));
app.use(cors({
  origin(origin, callback) {
    if (!origin || env.ALLOWED_ORIGINS.includes(normalizeOrigin(origin))) {
      return callback(null, true);
    }

    return callback(new HttpError(403, 'Origen no permitido.'));
  },
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'x-admin-pin'],
  maxAge: 600
}));
app.use(express.json({ limit: '50kb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api', apiRouter);
app.use(notFoundHandler);
app.use(errorHandler);

// Default export para el entrypoint de Vercel (backend/app.js); server.ts sigue siendo el entrypoint local/Render.
export default app;

function normalizeOrigin(origin: string) {
  return origin.replace(/\/$/, '');
}
