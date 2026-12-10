import { ForbiddenException } from '@nestjs/common';
import { PortalScopeService } from './portal-scope.service';

function makePrisma() {
  return {
    user: { findUnique: jest.fn() },
    case: { findFirst: jest.fn() },
    document: { findFirst: jest.fn() },
    appointment: { findFirst: jest.fn() },
  };
}

describe('PortalScopeService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let scope: PortalScopeService;

  beforeEach(() => {
    prisma = makePrisma();
    scope = new PortalScopeService(prisma as never);
  });

  describe('requireActor (fail closed)', () => {
    it.each([
      ['no actor', undefined],
      ['no role', { userId: 'u1' }],
      ['no userId', { role: 'admin' }],
      ['empty userId', { userId: '', role: 'admin' }],
    ])('denies %s', (_label, actor) => {
      expect(() => scope.requireActor(actor as never)).toThrow(ForbiddenException);
    });

    it('returns the actor when complete', () => {
      expect(scope.requireActor({ userId: 'u1', role: 'clerk' })).toEqual({
        userId: 'u1',
        role: 'clerk',
      });
    });
  });

  describe('where builders', () => {
    it('gives admin and clerk firm-wide access (no filter)', async () => {
      await expect(scope.caseWhereForActor({ userId: 'u1', role: 'admin' })).resolves.toBeUndefined();
      await expect(scope.documentWhereForActor({ userId: 'u1', role: 'clerk' })).resolves.toBeUndefined();
      await expect(scope.appointmentWhereForActor({ userId: 'u1', role: 'admin' })).resolves.toBeUndefined();
    });

    it('limits lawyers to their assigned cases', async () => {
      await expect(scope.caseWhereForActor({ userId: 'law1', role: 'lawyer' })).resolves.toEqual({
        assigneeId: 'law1',
      });
      await expect(scope.documentWhereForActor({ userId: 'law1', role: 'lawyer' })).resolves.toEqual({
        case: { assigneeId: 'law1' },
      });
    });

    it('limits clients to their linked client and shared documents', async () => {
      prisma.user.findUnique.mockResolvedValue({ clientId: 'c1', role: 'client' });
      await expect(scope.caseWhereForActor({ userId: 'cu1', role: 'client' })).resolves.toEqual({
        clientId: 'c1',
      });
      await expect(scope.documentWhereForActor({ userId: 'cu1', role: 'client' })).resolves.toEqual({
        sharedWithClient: true,
        case: { clientId: 'c1' },
      });
    });

    it('denies a client account with no linked client profile', async () => {
      prisma.user.findUnique.mockResolvedValue({ clientId: null, role: 'client' });
      await expect(scope.caseWhereForActor({ userId: 'cu1', role: 'client' })).rejects.toThrow(
        ForbiddenException,
      );
    });

    it.each(['caseWhereForActor', 'documentWhereForActor', 'appointmentWhereForActor'] as const)(
      '%s denies unknown roles and missing actors',
      async (method) => {
        await expect(scope[method]({ userId: 'u1', role: 'intern' })).rejects.toThrow(ForbiddenException);
        await expect(scope[method](undefined)).rejects.toThrow(ForbiddenException);
      },
    );
  });

  describe('assert*Access', () => {
    it('lets firm-wide staff through without a lookup', async () => {
      await scope.assertCaseAccess({ userId: 'u1', role: 'clerk', caseId: 'k1' });
      expect(prisma.case.findFirst).not.toHaveBeenCalled();
    });

    it('allows a lawyer on an assigned case and denies otherwise', async () => {
      prisma.case.findFirst.mockResolvedValueOnce({ id: 'k1' });
      await expect(
        scope.assertCaseAccess({ userId: 'law1', role: 'lawyer', caseId: 'k1' }),
      ).resolves.toBeUndefined();
      expect(prisma.case.findFirst).toHaveBeenCalledWith({
        where: { id: 'k1', assigneeId: 'law1' },
        select: { id: true },
      });

      prisma.case.findFirst.mockResolvedValueOnce(null);
      await expect(
        scope.assertCaseAccess({ userId: 'law1', role: 'lawyer', caseId: 'k2' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('only lets clients reach shared documents on their own cases', async () => {
      prisma.user.findUnique.mockResolvedValue({ clientId: 'c1', role: 'client' });
      prisma.document.findFirst.mockResolvedValueOnce({ id: 'd1' });
      await scope.assertDocumentAccess({ userId: 'cu1', role: 'client', documentId: 'd1' });
      expect(prisma.document.findFirst).toHaveBeenCalledWith({
        where: { id: 'd1', sharedWithClient: true, case: { clientId: 'c1' } },
        select: { id: true },
      });

      prisma.document.findFirst.mockResolvedValueOnce(null);
      await expect(
        scope.assertDocumentAccess({ userId: 'cu1', role: 'client', documentId: 'd2' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it.each(['assertCaseAccess', 'assertDocumentAccess', 'assertAppointmentAccess'] as const)(
      '%s denies missing roles and unknown roles',
      async (method) => {
        const input = { userId: 'u1', caseId: 'x', documentId: 'x', appointmentId: 'x' };
        await expect(scope[method](input as never)).rejects.toThrow(ForbiddenException);
        await expect(scope[method]({ ...input, role: 'intern' } as never)).rejects.toThrow(
          ForbiddenException,
        );
        await expect(scope[method]({ ...input, userId: '', role: 'admin' } as never)).rejects.toThrow(
          ForbiddenException,
        );
      },
    );
  });
});
