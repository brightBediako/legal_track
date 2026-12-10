import { ArgumentMetadata, BadRequestException } from '@nestjs/common';
import { createValidationPipe } from '../app.setup';
import { LoginDto } from './auth/dto/login.dto';
import { CreateAppointmentDto } from './appointments/dto/create-appointment.dto';
import { CreateCaseDto } from './cases/dto/create-case.dto';
import { UpdateClientDto } from './clients/dto/update-client.dto';
import { UpdateDocumentDto } from './documents/dto/update-document.dto';
import { UploadDocumentDto } from './documents/dto/upload-document.dto';

const pipe = createValidationPipe();
const run = (metatype: ArgumentMetadata['metatype'], value: unknown) =>
  pipe.transform(value, { type: 'body', metatype });

describe('request DTO validation (global ValidationPipe)', () => {
  it('accepts a valid body and strips unknown fields', async () => {
    const out = await run(CreateCaseDto, { title: 'Case', status: 'open', id: 'evil', hacked: true });
    expect(out).toEqual(expect.objectContaining({ title: 'Case', status: 'open' }));
    expect(out).not.toHaveProperty('id');
    expect(out).not.toHaveProperty('hacked');
  });

  it.each([
    ['non-string title', CreateCaseDto, { title: 123, status: 'open' }],
    ['missing status', CreateCaseDto, { title: 'Case' }],
    ['invalid court date', CreateCaseDto, { title: 'Case', status: 'open', courtDate: 'soon' }],
    ['oversized title', CreateCaseDto, { title: 'x'.repeat(201), status: 'open' }],
    ['operator object as email', LoginDto, { email: { $ne: 1 }, password: 'x' }],
    ['missing startsAt', CreateAppointmentDto, { title: 'A', type: 'meeting' }],
    ['isActive as string', UpdateClientDto, { isActive: 'false' }],
    ['sharedWithClient as string (JSON)', UpdateDocumentDto, { sharedWithClient: 'true' }],
    ['unknown storage provider', UploadDocumentDto, { provider: 'ftp' }],
    ['sharedWithClient not true/false (multipart)', UploadDocumentDto, { sharedWithClient: 'yes' }],
  ])('rejects %s', async (_label, dto, body) => {
    await expect(run(dto, body)).rejects.toThrow(BadRequestException);
  });

  it('allows null for nullable update fields', async () => {
    await expect(run(UpdateClientDto, { email: null, phone: null })).resolves.toBeDefined();
  });
});
