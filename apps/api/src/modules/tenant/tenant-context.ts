
import { Injectable } from '@nestjs/common';

@Injectable()
export class TenantContext {
  getOrganizationId(user: {
    organizationId: string;
  }): string {
    if (!user?.organizationId) {
      throw new Error('Organization context is missing');
    }

    return user.organizationId;
  }
}
