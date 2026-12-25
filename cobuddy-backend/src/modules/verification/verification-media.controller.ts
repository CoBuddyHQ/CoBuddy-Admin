import { Controller, Get, Query, Res, UnauthorizedException } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '@/common/decorators/auth.decorators';
import { VerificationService } from './verification.service';

@Controller('verification/media')
export class VerificationMediaController {
  constructor(private readonly verificationService: VerificationService) {}

  @Public()
  @Get('proxy')
  async proxy(@Query('token') token: string, @Res() res: Response) {
    if (!token || typeof token !== 'string' || token.length < 16) {
      throw new UnauthorizedException('A valid signed media token is required.');
    }
    return this.verificationService.proxySignedMedia(token, res);
  }
}
