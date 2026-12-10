import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '../enums/role.enum';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

function contextFor(req: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => undefined,
    getClass: () => undefined,
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  const jwt = new JwtService({ secret: 'unit-test-secret' });
  const guard = new JwtAuthGuard(jwt);

  it('rejects a missing header', async () => {
    await expect(guard.canActivate(contextFor({ headers: {} }))).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a non-Bearer scheme', async () => {
    const ctx = contextFor({ headers: { authorization: 'Basic abc' } });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a token signed with another secret', async () => {
    const other = await new JwtService({ secret: 'other' }).signAsync({ sub: 'u1', typ: 'access' });
    const ctx = contextFor({ headers: { authorization: `Bearer ${other}` } });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a non-access token type', async () => {
    const token = await jwt.signAsync({ sub: 'u1', typ: 'refresh' });
    const ctx = contextFor({ headers: { authorization: `Bearer ${token}` } });
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
  });

  it('accepts a valid access token and attaches the payload', async () => {
    const token = await jwt.signAsync({ sub: 'u1', role: 'admin', typ: 'access' });
    const req: Record<string, unknown> = { headers: { authorization: `Bearer ${token}` } };
    await expect(guard.canActivate(contextFor(req))).resolves.toBe(true);
    expect(req.user).toMatchObject({ sub: 'u1', role: 'admin' });
  });
});

describe('RolesGuard', () => {
  const guardWith = (roles: Role[] | undefined) => {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(roles) } as unknown as Reflector;
    return new RolesGuard(reflector);
  };

  it('allows any authenticated user when no roles are required', () => {
    expect(guardWith(undefined).canActivate(contextFor({ user: { role: 'client' } }))).toBe(true);
  });

  it('allows a listed role', () => {
    expect(guardWith([Role.admin, Role.clerk]).canActivate(contextFor({ user: { role: 'clerk' } }))).toBe(true);
  });

  it('denies an unlisted role', () => {
    expect(() => guardWith([Role.admin]).canActivate(contextFor({ user: { role: 'lawyer' } }))).toThrow(
      ForbiddenException,
    );
  });

  it('denies a user without a role', () => {
    expect(() => guardWith([Role.admin]).canActivate(contextFor({ user: {} }))).toThrow(ForbiddenException);
  });
});
