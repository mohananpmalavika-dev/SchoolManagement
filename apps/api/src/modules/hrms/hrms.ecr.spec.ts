import { HrmsService } from './hrms.service';

describe('HrmsService Indian Statutory Presets & EPF ECR CSV', () => {
  it('returns standard Indian EPF/ESI statutory preset rates', () => {
    const service = new HrmsService({} as any);
    const presets = service.getStatutoryPresets({
      userId: 'u1',
      tenantId: 't1',
      role: 'ACCOUNTANT',
    });

    expect(presets.epf.employeeRatePercent).toBe(12);
    expect(presets.epf.wageCeilingInr).toBe(15000);
    expect(presets.esi.employeeRatePercent).toBe(0.75);
    expect(presets.esi.employerRatePercent).toBe(3.25);
    expect(presets.esi.grossWageCeilingInr).toBe(21000);
  });

  it('exports EPFO ECR CSV for approved payroll run', async () => {
    const prisma: any = {
      payrollRun: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'run-1',
          status: 'APPROVED',
          payslips: [
            {
              grossSalary: 25000,
              lossOfPayDays: 1,
              breakdown: {
                components: [
                  { code: 'BASIC', type: 'EARNING', amount: 18000 },
                  { code: 'PF_EE', type: 'DEDUCTION', amount: 1800, statutoryType: 'PF' },
                ],
              },
              employee: {
                employeeCode: 'EMP001',
                firstName: 'Ananya',
                lastName: 'Nair',
                statutoryProfile: { uanNumber: '100900112233', pfApplicable: true },
              },
            },
          ],
        }),
      },
    };
    const service = new HrmsService(prisma);
    const csv = await service.exportEcrCsv(
      { userId: 'u1', tenantId: 't1', role: 'ACCOUNTANT' },
      'run-1',
    );

    expect(csv).toContain('"UAN","Employee Code","Member Name"');
    expect(csv).toContain('"100900112233","EMP001","Ananya Nair","25000","15000","15000","15000","1800","1250","550","1"');
  });
});
