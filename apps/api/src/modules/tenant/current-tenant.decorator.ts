
import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';

interface TenantRequest {
  user?: {
    organizationId: string;
  };
}

export const CurrentTenant = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const request =
      context.switchToHttp().getRequest<TenantRequest>();

    const organizationId = request.user?.organizationId;

    if (!organizationId) {
      throw new UnauthorizedException('Organization context is missing');
    }

    return organizationId;
  },
);
