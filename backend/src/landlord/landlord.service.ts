import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from 'generated/prisma/client';
import { canAt } from 'src/auth/access';
import { HashidService } from 'src/common/hashid/hashid.service';
import prisma from 'lib/db';


@Injectable()
export class LandlordService {
  constructor(
    private readonly hashidservice: HashidService,
  ) {}

  //lease
  async findActiveByTenant(tenantId: number) {
    console.log(tenantId)
    return prisma.lease.findFirst({
      where: {
        tenantId, // ✅ This is fine if tenantId is definitely a number
      },
      orderBy: { startDate: 'desc' },
      select: {
        code: true,
      },
    });
  }

  async findActiveByHouseAndUnit(houseId: number, unitId: number) {
    return prisma.lease.findFirst({
      where: {
        houseId,
        unitId,
        status: 'ACTIVE',
      },
      select: { code: true },
    });
  }

  /** Everyone who has rented the unit, current tenant first; past tenants only where the user may see them. */
  async tenancies(where: Prisma.UnitWhereInput) {
    const unit = await prisma.unit.findFirst({ where, select: { id: true, number: true, houseId: true, house: { select: { name: true } } } });
    if (!unit) throw new NotFoundException('That unit does not exist.');

    const leases = await prisma.lease.findMany({
      where: { unitId: unit.id, ...(canAt('pastTenants.view', unit.houseId) ? {} : { status: 'ACTIVE' }) },
      orderBy: [{ status: 'asc' }, { startDate: 'desc' }],
      select: { code: true, status: true, startDate: true, terminationDate: true, tenant: { select: { name: true } } },
    });
    const day = (d: Date) => d.toLocaleDateString('en-GB');

    return {
      unit: unit.number,
      house: unit.house.name,
      tenancies: leases.map((l) => ({
        code: l.code,
        name: l.tenant.name,
        current: l.status === 'ACTIVE',
        from: day(l.startDate),
        to: l.terminationDate ? day(l.terminationDate) : null,
      })),
    };
  }

  async create(createLandlordDto: Prisma.LandlordCreateInput) {
    return prisma.landlord.create({ data: createLandlordDto });
  }

  async findAll() {
    return prisma.landlord.findMany({});
  }

  async getAll() {
    const landlords = await prisma.landlord.findMany({
      select: {
        id: true,
        name: true,
        contact: true,
        email: true,
        nationalId: true,
      },
    });

    return landlords.map((landlord) => ({
      ...landlord,
      id: this.hashidservice.encode(landlord.id),
    }));
  }

  async findOne(id: number) {
    return prisma.landlord.findUnique({
      where: {
        id,
      },
      include: {
        house: true,
      },
    });
  }

  update(id: number, updateLandlordDto: Prisma.LandlordUpdateInput) {
    return prisma.landlord.update({
      where: {
        id,
      },
      data: updateLandlordDto,
    });
  }

  async remove(id: number) {
    return prisma.landlord.delete({
      where: {
        id,
      },
    });
  }
}
