import {
  Body,
  Controller,
  Headers,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Request } from 'express';
import { Auth } from '../auth/auth.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../auth/current-user.decorator';
import { CurrentTenant } from '../tenant/current-tenant.decorator';
import { VerifyPaymentDto } from './dto/verify-payment.dto';
import { PaymentsService } from './payments.service';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('orders/:orderId/checkout')
  @Auth(Role.OWNER, Role.SALES)
  createCheckout(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId') orderId: string,
  ) {
    return this.paymentsService.createCheckout(
      organizationId,
      user.userId,
      orderId,
    );
  }

  @Post('orders/:orderId/simulate')
  @Auth(Role.OWNER, Role.SALES)
  simulate(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId') orderId: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.paymentsService.simulatePayment(
      organizationId,
      user.userId,
      orderId,
      idempotencyKey,
    );
  }

  @Post('verify')
  @Auth(Role.OWNER, Role.SALES)
  verify(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: VerifyPaymentDto,
  ) {
    return this.paymentsService.verifyCheckout(
      organizationId,
      user.userId,
      body,
    );
  }

  @Post('webhook')
  async webhook(
    @Req() request: Request,
    @Headers('x-razorpay-signature') signature: string | undefined,
  ) {
    const rawBody =
      (request as Request & { rawBody?: Buffer }).rawBody ??
      Buffer.from(JSON.stringify(request.body));
    return this.paymentsService.processWebhook(signature, rawBody);
  }

  @Post('orders/:orderId/refund')
  @Auth(Role.OWNER)
  refund(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId') orderId: string,
  ) {
    return this.paymentsService.refund(
      organizationId,
      user.userId,
      orderId,
    );
  }

  @Post('reconcile')
  @Auth(Role.OWNER)
  reconcile(
    @CurrentTenant() organizationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.paymentsService.reconcilePending(
      organizationId,
      user.userId,
    );
  }
}
