import type { Request, Response } from 'express';
import { getAuthUser } from '../../middleware/auth.js';
import { getValidated } from '../../middleware/validate.js';
import type { IdParam } from '../../shared/schemas.js';
import type { IssueLoanInput, ListLoansQuery, ListMyLoansQuery } from './loans.schemas.js';
import * as loansService from './loans.service.js';

export async function listLoans(req: Request, res: Response): Promise<void> {
  const query = getValidated<ListLoansQuery>(req, 'query');
  const result = await loansService.listLoans(query);
  res.status(200).json(result);
}

export async function listMyLoans(req: Request, res: Response): Promise<void> {
  const user = getAuthUser(req);
  const query = getValidated<ListMyLoansQuery>(req, 'query');
  const result = await loansService.listMyLoans(user, query);
  res.status(200).json(result);
}

export async function issueLoan(req: Request, res: Response): Promise<void> {
  const actor = getAuthUser(req);
  const body = getValidated<IssueLoanInput>(req, 'body');
  const loan = await loansService.issueLoan(actor, body);
  res.status(201).json({ data: loan });
}

export async function getLoan(req: Request, res: Response): Promise<void> {
  const actor = getAuthUser(req);
  const { id } = getValidated<IdParam>(req, 'params');
  const loan = await loansService.getLoanById(id, actor);
  res.status(200).json({ data: loan });
}

export async function returnLoan(req: Request, res: Response): Promise<void> {
  const { id } = getValidated<IdParam>(req, 'params');
  const loan = await loansService.returnLoan(id);
  res.status(200).json({ data: loan });
}

export async function renewLoan(req: Request, res: Response): Promise<void> {
  const actor = getAuthUser(req);
  const { id } = getValidated<IdParam>(req, 'params');
  const loan = await loansService.renewLoan(actor, id);
  res.status(200).json({ data: loan });
}
