import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const HEADER_NAME = 'x-request-id';
const MAX_LENGTH = 100;

export function requestId(req: Request, res: Response, next: NextFunction): void {
  const headerValue = req.headers[HEADER_NAME];
  const incoming = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const id = incoming && incoming.length <= MAX_LENGTH ? incoming : randomUUID();

  req.id = id;
  res.setHeader('X-Request-Id', id);
  next();
}
