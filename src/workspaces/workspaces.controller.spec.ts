import { BadRequestException } from '@nestjs/common';
import { AuthenticatedRequest } from '../common/types/authenticated-request';
import { PrismaService } from '../prisma/prisma.service';
import { WorkspacesController } from './workspaces.controller';

describe('Workspace slug contract', () => {
  const create = jest.fn();
  const controller = new WorkspacesController({
    workspace: { create },
  } as unknown as PrismaService);
  const req = { user: { id: 'fixture-owner' } } as AuthenticatedRequest;

  beforeEach(() => jest.resetAllMocks());

  it.each(['a', 'ab', 'x'.repeat(64), 'ADMIN', 'a.b', 'a--b'])(
    'rejects malformed, reserved or out-of-range slug %s before persistence',
    async (slug) => {
      await expect(
        controller.create(req, { name: 'Fixture', slug }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(create).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['AbC', 'abc'],
    [' ABC-Test ', 'abc-test'],
    ['X'.repeat(60), 'x'.repeat(60)],
    ['X'.repeat(61), 'x'.repeat(61)],
    ['X'.repeat(63), 'x'.repeat(63)],
  ])(
    'normalizes valid slug %s to %s before persistence',
    async (slug, normalized) => {
      await controller.create(req, { name: 'Fixture', slug });
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ slug: normalized }) as unknown,
        }),
      );
    },
  );
});
