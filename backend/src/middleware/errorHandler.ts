import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../utils/httpError.js';
import { env } from '../config/env.js';

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (error instanceof ZodError) {
    // Las validaciones propias (superRefine / regex con mensaje) explican el problema mejor que el genérico.
    const customIssue = error.issues.find((issue) => issue.code === 'custom' || issue.code === 'invalid_format');
    const customMessage = customIssue?.message && !customIssue.message.startsWith('Invalid') ? customIssue.message : null;

    return res.status(400).json({
      error: 'ValidationError',
      message: customMessage ?? 'Parametros invalidos.',
      details: error.flatten()
    });
  }

  if (error instanceof HttpError) {
    if (error.statusCode >= 500 || env.NODE_ENV !== 'production') {
      console.error(error.details ?? error);
    }

    return res.status(error.statusCode).json({
      error: 'HttpError',
      message: error.message,
      ...(env.NODE_ENV === 'production' ? {} : { details: error.details })
    });
  }

  // Errores de express.json (JSON mal formado, cuerpo demasiado grande): son del cliente, no del servidor.
  if (isBodyParserError(error)) {
    return res.status(error.status).json({
      error: 'BadRequest',
      message: error.type === 'entity.too.large'
        ? 'La solicitud es demasiado grande.'
        : 'El cuerpo de la solicitud no es un JSON válido.'
    });
  }

  console.error(error);
  return res.status(500).json({
    error: 'InternalServerError',
    message: 'No pudimos procesar la solicitud.'
  });
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({
    error: 'NotFound',
    message: 'Ruta no encontrada.'
  });
}

function isBodyParserError(error: unknown): error is { status: number; type: string } {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const candidate = error as { status?: unknown; type?: unknown };
  return typeof candidate.type === 'string'
    && candidate.type.startsWith('entity.')
    && typeof candidate.status === 'number'
    && candidate.status >= 400
    && candidate.status < 500;
}
