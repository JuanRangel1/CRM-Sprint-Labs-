import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import { BatchListQueryDto, ClaimExportQueryDto, CreateBatchDto, UpdateBatchDto, ClaimListQueryDto, ClaimSummaryQueryDto, CreateClaimDto, TransitionClaimDto, UpdateClaimDto } from './billing.dto';
import { BillingService } from './billing.service';

@ApiTags('billing')
@ApiBearerAuth()
@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @RequirePermissions(Permission.FINANCE_READ)
  @Get('summary')
  summary(@CurrentTenantUser() user: TenantUser, @Query() q: ClaimSummaryQueryDto) {
    return this.billing.summary(user, q);
  }

  /** Planilha das guias da competência (CSV com ";" e BOM, para o Excel brasileiro). */
  @RequirePermissions(Permission.FINANCE_READ)
  @Header('Cache-Control', 'no-store')
  @Get('claims/export')
  async export(@CurrentTenantUser() user: TenantUser, @Query() q: ClaimExportQueryDto, @Res({ passthrough: true }) res: Response) {
    const { csv, truncated } = await this.billing.exportCsv(user, q);
    res.type('text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="guias-${q.competence}.csv"`);
    if (truncated) res.setHeader('X-Export-Truncated', 'true');
    return csv;
  }

  @RequirePermissions(Permission.FINANCE_READ)
  @Get('claims')
  list(@CurrentTenantUser() user: TenantUser, @Query() q: ClaimListQueryDto) {
    return this.billing.list(user, q);
  }

  @RequirePermissions(Permission.FINANCE_WRITE)
  @Post('claims')
  create(@CurrentTenantUser() user: TenantUser, @Body() dto: CreateClaimDto) {
    return this.billing.create(user, dto);
  }

  // Sem DELETE: guias se cancelam (status CANCELED), nunca se apagam.
  @RequirePermissions(Permission.FINANCE_WRITE)
  @Patch('claims/:id')
  update(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateClaimDto) {
    return this.billing.update(user, id, dto);
  }

  @RequirePermissions(Permission.FINANCE_WRITE)
  @Post('claims/:id/transition')
  transition(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TransitionClaimDto) {
    return this.billing.transition(user, id, dto);
  }

  @RequirePermissions(Permission.FINANCE_READ)
  @Get('batches')
  listBatches(@CurrentTenantUser() user: TenantUser, @Query() q: BatchListQueryDto) {
    return this.billing.listBatches(user, q);
  }

  /** Envia como lote todas as guias em rascunho do convênio na competência. */
  @RequirePermissions(Permission.FINANCE_WRITE)
  @Post('batches')
  createBatch(@CurrentTenantUser() user: TenantUser, @Body() dto: CreateBatchDto) {
    return this.billing.createBatch(user, dto);
  }

  @RequirePermissions(Permission.FINANCE_WRITE)
  @Patch('batches/:id')
  setProtocol(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBatchDto) {
    return this.billing.setBatchProtocol(user, id, dto);
  }
}
