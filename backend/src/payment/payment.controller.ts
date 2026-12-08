import { Controller, Get, Post, Body, Patch, Param, Delete, Query, HttpException, HttpStatus, ParseIntPipe } from '@nestjs/common';
import { PaymentService, MonthTotals, TenantLedgerEntry } from './payment.service';
import { Prisma } from 'generated/prisma/client';
import { HashidPipe } from 'src/common/hashid/hashid.pipe';
import { HashidService } from 'src/common/hashid/hashid.service';
import { MONTH_NAMES } from './ledger.util';
import { ListQuery } from 'src/common/list-query';
import { Need } from 'src/auth/need.decorator';
import { canAt, currentAccess } from 'src/auth/access';
import { only } from 'src/common/only';

const PAYMENT_FIELDS = ['amount', 'paymentMethod', 'reference', 'date', 'comment'] as const;
/** Past tenants' rows count only where the user may see past tenants. */
const withPast = (flag: string | undefined, houseId: number) => flag === 'true' && canAt('pastTenants.view', houseId);

@Controller('payment')
export class PaymentController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly hashidService: HashidService,
  ) {}

  //frontend
  // Wired to V2 (billingPeriod-driven engine). V1 methods remain on PaymentService, unused by routes.
  @Get('summary')
  @Need('payments.view')
  async getManagerSummary(@Query('includePastTenantsData') includePastTenantsData?: string) {
    const access = currentAccess();
    return this.paymentService.getManagerLevelSummaryV2(
      includePastTenantsData === 'true',
      access?.houses('payments.view'),
      access?.houses('pastTenants.view'),
    );
  }

  @Get(':houseId/summary')
  @Need('payments.view', 'house:params.houseId')
  async getHouseSummary(
    @Param('houseId', HashidPipe) houseId: number,
    @Query('includePastTenantsData') includePastTenantsData?: string,
  ) {
    return this.paymentService.getHouseLevelSummaryV2(houseId, withPast(includePastTenantsData, houseId));
  }

  @Get(':houseId/summary/units')
  @Need('payments.view', 'house:params.houseId')
  async getHouseMonthUnits(
    @Param('houseId', HashidPipe) houseId: number,
    @Query('year', ParseIntPipe) year: number,
    @Query('month') month: string,
    @Query('includePastTenantsData') includePastTenantsData?: string,
  ) {
    if (!MONTH_NAMES.includes(month)) {
      throw new HttpException('Unknown month.', HttpStatus.BAD_REQUEST);
    }
    return this.paymentService.getHouseMonthUnitsV2(houseId, year, month, withPast(includePastTenantsData, houseId));
  }

  @Get('future-dated')
  @Need('payments.view')
  futureDated(@Query('leaseCode') leaseCode?: string) {
    return this.paymentService.futureDated(leaseCode);
  }

  @Get('filed-on')
  @Need('payments.add', 'leaseCode:query.code')
  filedOn(@Query('code') code: string, @Query('date') date: string) {
    const day = new Date(date);
    if (isNaN(day.getTime())) throw new HttpException('Invalid date format.', HttpStatus.BAD_REQUEST);
    return this.paymentService.filedOn(code, day);
  }

  @Get('le/:leaseCode/summary')
  @Need('payments.view', 'leaseCode:params.leaseCode')
  async getTenantSummary(@Param('leaseCode') leaseCode: string) {
    return this.paymentService.getTenantLevelSummaryV2(leaseCode);
  }

  @Post('createPayment')
  @Need('payments.add', 'leaseCode:body.lease.connect.code')
  async createPayment(@Body() body: any) {
    try {
      const { lease, house, unit, allowOutsideTenancy, ...fields } = body ?? {};
      const createPaymentDto: any = { ...only(fields, PAYMENT_FIELDS), lease };
      if (typeof createPaymentDto.lease?.connect?.code !== 'string' || !createPaymentDto.lease.connect.code) {
        throw new HttpException(
          'Lease code is required.',
          HttpStatus.BAD_REQUEST,
        );
      }

      if (!createPaymentDto.date) {
        throw new HttpException('Date is required.', HttpStatus.BAD_REQUEST);
      }

      const parsedDate = new Date(createPaymentDto.date);
      if (isNaN(parsedDate.getTime())) {
        throw new HttpException('Invalid date format.', HttpStatus.BAD_REQUEST);
      }

      createPaymentDto.date = parsedDate;
      createPaymentDto.lease = { connect: { code: createPaymentDto.lease.connect.code } };

      const payment = await this.paymentService.createPayment(createPaymentDto, allowOutsideTenancy === true);

      return {
        message: 'Payment created successfully.',
      };
    } catch (error) {
      console.error('Failed to create payment:', error);

      if (error instanceof HttpException) {
        throw error;
      }

      throw new HttpException(
        'Internal server error. Please try again.',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  //backend
  @Post()
  create(
    @Body()
    createPaymentDto: Prisma.paymentCreateInput,
  ) {
    return this.paymentService.create(createPaymentDto);
  }

  // @Post('webhook')
  // receiveMpesaPayment(@Body() payload: any) {
  //   return this.paymentService.processMpesaPayment(payload);
  // }

  @Get()
  findAll() {
    return this.paymentService.findAll();
  }

  @Get('getAll')
  @Need('payments.view')
  getAll(@Query() query: ListQuery) {
    return this.paymentService.getAll(query);
  }

  @Get('getAll/filters')
  @Need('payments.view')
  getAllFilters() {
    return this.paymentService.getAllFilters();
  }

  @Get('recent')
  @Need('payments.view')
  recent() {
    return this.paymentService.recent();
  }

  @Get('unit/:unitId')
  getAllUnit(@Param('unitId', HashidPipe) unitId: string) {
    return this.paymentService.getAllUnit(+unitId);
  }

  @Get('byHouseId/:houseId')
  @Need('payments.view', 'house:params.houseId')
  findAll2(@Param('houseId', HashidPipe) houseId: string) {
    return this.paymentService.findAll2(+houseId);
  }

  @Get('get/tenant/:leaseCode')
  @Need('payments.view', 'leaseCode:params.leaseCode')
  findAll3(@Param('leaseCode') leaseCode: string) {
    return this.paymentService.findAll3(leaseCode);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.paymentService.findOne(+id);
  }
  @Patch('editPayment/:id')
  @Need('payments.edit', 'payment:params.id')
  async update(
    @Param('id', HashidPipe) id: string,
    @Body() updatePaymentDto: Prisma.paymentUpdateInput & { allowOutsideTenancy?: boolean },
  ) {
    try {
      const { allowOutsideTenancy, ...fields } = updatePaymentDto;
      const updated = await this.paymentService.update(+id, only(fields, PAYMENT_FIELDS), allowOutsideTenancy === true);

      if (!updated) {
        throw new HttpException(
          { message: 'Payment not found or cannot be edited.' },
          HttpStatus.BAD_REQUEST,
        );
      }

      return {
        message: 'Payment updated successfully.',
        note: updated.note,
      };
    } catch (error) {
      console.error('Error updating payment:', error);

      if (error instanceof HttpException) {
        throw error;
      }

      throw new HttpException(
        { message: 'Failed to update payment.', details: error.message },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Delete('deleteTransaction/:id')
  @Need('payments.delete', 'payment:params.id')
  remove(@Param('id', HashidPipe) id: string) {
    return this.paymentService.remove(+id);
  }

  @Get('housesSummary/:year')
  async getHouseSummaries(@Param('year') year: string) {
    return this.paymentService.getHouseSummaries(Number(year));
  }

  @Get('house/:houseId/:year')
  async getUnitsUsedPerMonth(
    @Param('houseId', HashidPipe) houseId: string,
    @Param('year') year: string,
  ) {
    return this.paymentService.payments(Number(houseId), Number(year));
  }

  @Get('lease/:unitId/:year')
  async getLeaseSummary(
    @Param('unitId', HashidPipe) unitId: string,
    @Param('year') year: string,
  ) {
    return this.paymentService.getLeaseSummary(Number(unitId), Number(year));
  }

  @Get('years/:houseId')
  async getPaidYears(@Param('houseId', HashidPipe) houseId: string) {
    return this.paymentService.getPaidYears(Number(houseId));
  }

  @Get('years/unit/:unitId')
  async getPaidUnitYears(@Param('unitId', HashidPipe) unitId: string) {
    return this.paymentService.getPaidUnitYears(Number(unitId));
  }

  @Get('all/years')
  async getYears() {
    return this.paymentService.getYears();
  }

  @Delete('deletePayments')
  async deleteMany(@Body('ids') ids: string[]) {
    console.log(ids);
    try {
      const idArray = ids.map((id) => this.hashidService.decode(id));

      if (idArray.length === 0) {
        throw new HttpException(
          { message: 'No payment IDs provided.' },
          HttpStatus.BAD_REQUEST,
        );
      }

      const result = await this.paymentService.deleteMany(idArray);

      if (result.count === 0) {
        throw new HttpException(
          {
            message: 'No payments were deleted. Please check the provided IDs.',
          },
          HttpStatus.NOT_FOUND,
        );
      }

      return {
        message: `${result.count} payment(s) deleted successfully.`,
      };
    } catch (error) {
      console.error('Delete many payments error:', error);

      if (error instanceof HttpException) {
        throw error;
      }

      throw new HttpException(
        { message: 'Failed to delete payments.', details: error.message },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('houseDisplay/:houseId/:year')
  async houseDisplay(
    @Param('houseId', HashidPipe) houseId: string,
    @Param('year') year: string,
  ): Promise<MonthTotals[]> {
    return this.paymentService.houseDisplay(Number(houseId), Number(year));
  }

  @Get('dashboard/:year')
  async dashboardDisplay(@Param('year') year: string): Promise<MonthTotals[]> {
    return this.paymentService.dashboardDisplay(Number(year));
  }

  @Get('tenant-ledger/:leaseCode/:year')
  async tenantLedger(
    @Param('leaseCode') leaseCode: string,
    @Param('year') year: string,
  ): Promise<TenantLedgerEntry[]> {
    return this.paymentService.ledgerForTenant(leaseCode, Number(year));
  }

  //reports
  @Get('report/yearly/:houseId')
  @Need('reports.view', 'house:params.houseId')
  yearlyReport(
    @Param('houseId', HashidPipe) houseId: number,
    @Query('year') year: string,
    @Query('startMonth') startMonth: string,
    @Query('endMonth') endMonth: string,
    @Query('includePastTenantsData') includePastTenantsData?: string,
  ) {
    return this.paymentService.yearlyReportV2(
      houseId,
      year,
      startMonth,
      endMonth,
      withPast(includePastTenantsData, houseId),
    );
  }

  @Get('report/monthly/:houseId')
  @Need('reports.view', 'house:params.houseId')
  monthlyReport(
    @Param('houseId', HashidPipe) houseId: number,
    @Query('year', ParseIntPipe) year: number,
    @Query('month', ParseIntPipe) month: number,
    @Query('includePastTenantsData') includePastTenantsData?: string,
  ) {
    const includePast = withPast(includePastTenantsData, houseId);
    return this.paymentService.monthlyReportV2(houseId, month, year, includePast);
  }
}
