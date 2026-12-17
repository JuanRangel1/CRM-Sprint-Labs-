import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantUser } from '../common/auth-user';
import { CurrentTenantUser, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/permissions';
import { CreateMovementDto, ExpiringQueryDto, CreateStockItemDto, MovementsQueryDto, StockListQueryDto, UpdateStockItemDto } from './stock.dto';
import { StockService } from './stock.service';

@ApiTags('stock')
@ApiBearerAuth()
@Controller('stock')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @RequirePermissions(Permission.STOCK_READ)
  @Get('items')
  list(@CurrentTenantUser() user: TenantUser, @Query() q: StockListQueryDto) {
    return this.stock.list(user, q);
  }

  @RequirePermissions(Permission.STOCK_MANAGE)
  @Post('items')
  create(@CurrentTenantUser() user: TenantUser, @Body() dto: CreateStockItemDto) {
    return this.stock.create(user, dto);
  }

  // Sem DELETE: desative com { active: false }. O saldo só muda por movimentação.
  @RequirePermissions(Permission.STOCK_MANAGE)
  @Patch('items/:id')
  update(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStockItemDto) {
    return this.stock.update(user, id, dto);
  }

  @RequirePermissions(Permission.STOCK_MANAGE)
  @Post('items/:id/movements')
  move(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateMovementDto) {
    return this.stock.move(user, id, dto);
  }

  @RequirePermissions(Permission.STOCK_READ)
  @Get('items/:id/movements')
  movements(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: MovementsQueryDto) {
    return this.stock.movements(user, id, q);
  }

  /** Lotes de um item com saldo, do que vence primeiro ao que vence depois. */
  @RequirePermissions(Permission.STOCK_READ)
  @Get('items/:id/batches')
  batches(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.stock.batches(user, id);
  }

  /** Lotes com saldo que vencem na janela (ou já venceram). */
  @RequirePermissions(Permission.STOCK_READ)
  @Get('expiring')
  expiring(@CurrentTenantUser() user: TenantUser, @Query() q: ExpiringQueryDto) {
    return this.stock.expiring(user, q.days ?? 30);
  }

  /** Recall: quem recebeu material deste lote. Mostra pacientes, então exige também patients:read. */
  @RequirePermissions(Permission.STOCK_READ, Permission.PATIENTS_READ)
  @Get('batches/:id/usage')
  batchUsage(@CurrentTenantUser() user: TenantUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.stock.batchUsage(user, id);
  }

  /** Material (lote e validade) que um paciente recebeu. */
  @RequirePermissions(Permission.STOCK_READ, Permission.PATIENTS_READ)
  @Get('patients/:patientId/usage')
  patientUsage(@CurrentTenantUser() user: TenantUser, @Param('patientId', ParseUUIDPipe) patientId: string) {
    return this.stock.patientUsage(user, patientId);
  }
}
