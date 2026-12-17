import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import { CreateTransactionDto, SummaryQueryDto, TransactionListQueryDto, UpdateTransactionDto } from './finance.dto';
import { FinanceService } from './finance.service';

@ApiTags('finance')
@ApiBearerAuth()
@Controller('finance')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @RequirePermissions(Permission.FINANCE_READ)
  @Get('summary')
  summary(@CurrentTenantUser() user: TenantUser, @Query() q: SummaryQueryDto) {
    return this.finance.summary(user, q);
  }

  @RequirePermissions(Permission.FINANCE_READ)
  @Get('transactions')
  list(@CurrentTenantUser() user: TenantUser, @Query() q: TransactionListQueryDto) {
    return this.finance.list(user, q);
  }

  @RequirePermissions(Permission.FINANCE_WRITE)
  @Post('transactions')
  create(@CurrentTenantUser() user: TenantUser, @Body() dto: CreateTransactionDto) {
    return this.finance.create(user, dto);
  }

  // Não há DELETE: lançamentos são cancelados (status CANCELED), nunca apagados.
  @RequirePermissions(Permission.FINANCE_WRITE)
  @Patch('transactions/:id')
  update(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTransactionDto) {
    return this.finance.update(user, id, dto);
  }
}
