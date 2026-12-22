import type {
  Envelope,
  IssueLoanInput,
  Loan,
  LoansQuery,
  MyLoansQuery,
  Paginated,
} from '../types/api';
import { apiRequest, toQueryString } from './http';

export function listMyLoans(params: MyLoansQuery = {}): Promise<Paginated<Loan>> {
  return apiRequest<Paginated<Loan>>(`/loans/my${toQueryString({ ...params })}`);
}

export function listLoans(params: LoansQuery = {}): Promise<Paginated<Loan>> {
  return apiRequest<Paginated<Loan>>(`/loans${toQueryString({ ...params })}`);
}

export async function issueLoan(input: IssueLoanInput): Promise<Loan> {
  const response = await apiRequest<Envelope<Loan>>('/loans', {
    method: 'POST',
    body: input,
  });
  return response.data;
}

export async function returnLoan(id: string): Promise<Loan> {
  const response = await apiRequest<Envelope<Loan>>(`/loans/${encodeURIComponent(id)}/return`, {
    method: 'POST',
  });
  return response.data;
}

export async function renewLoan(id: string): Promise<Loan> {
  const response = await apiRequest<Envelope<Loan>>(`/loans/${encodeURIComponent(id)}/renew`, {
    method: 'POST',
  });
  return response.data;
}
